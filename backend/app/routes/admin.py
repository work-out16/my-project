import csv
import io
import secrets
from datetime import timedelta
from decimal import Decimal
from pathlib import Path

from flask import Blueprint, Response, current_app, g, jsonify, request
from sqlalchemy import and_, func, or_
from sqlalchemy.orm import contains_eager

from ..extensions import db
from ..models import (ORDER_STATUSES, PAYMENT_STATUSES, Category, Order, OrderItem, Product, ProductPhoto,
                      Review, User, WishlistItem, num, utcnow)
from ..services import chapa
from ..services import orders as order_service
from ..utils import ApiError, Fields, admin_required, json_body, like_pattern, paginate, slugify

bp = Blueprint("admin", __name__)

IMAGE_SIGNATURES = (
    (b"\x89PNG\r\n\x1a\n", "png"),
    (b"\xff\xd8\xff", "jpg"),
    (b"GIF87a", "gif"),
    (b"GIF89a", "gif"),
)


# =========================================================================== dashboard
@bp.get("/admin/stats")
@admin_required
def stats():
    config = current_app.config
    today = utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    since = today - timedelta(days=29)
    paid = and_(Order.payment_status == "paid", Order.status != "cancelled")

    revenue = db.session.query(func.coalesce(func.sum(Order.total), 0)).filter(paid).scalar()
    revenue_30d = db.session.query(func.coalesce(func.sum(Order.total), 0)).filter(
        paid, Order.paid_at >= since).scalar()

    revenue_by_day = {
        str(day): float(total or 0)
        for day, total in db.session.query(func.date(Order.paid_at), func.sum(Order.total))
        .filter(paid, Order.paid_at >= since).group_by(func.date(Order.paid_at)).all()
    }
    orders_by_day = {
        str(day): count
        for day, count in db.session.query(func.date(Order.created_at), func.count(Order.id))
        .filter(Order.created_at >= since, Order.status != "cancelled")
        .group_by(func.date(Order.created_at)).all()
    }
    series = []
    for offset in range(30):
        day = (since + timedelta(days=offset)).date().isoformat()
        series.append({"date": day, "revenue": round(revenue_by_day.get(day, 0), 2),
                       "orders": orders_by_day.get(day, 0)})

    by_status = {s: 0 for s in ORDER_STATUSES}
    by_status.update(dict(db.session.query(Order.status, func.count(Order.id)).group_by(Order.status).all()))

    top = (db.session.query(OrderItem.product_name, func.sum(OrderItem.quantity),
                            func.sum(OrderItem.unit_price * OrderItem.quantity))
           .join(Order, Order.id == OrderItem.order_id).filter(Order.status != "cancelled")
           .group_by(OrderItem.product_name).order_by(func.sum(OrderItem.quantity).desc()).limit(5).all())

    low_stock = (Product.query.filter(Product.is_active.is_(True), Product.stock <= config["LOW_STOCK_THRESHOLD"])
                 .order_by(Product.stock.asc(), Product.name.asc()).limit(8).all())
    recent = Order.query.options(contains_eager(Order.user)).join(User, User.id == Order.user_id) \
        .order_by(Order.created_at.desc(), Order.id.desc()).limit(6).all()

    return jsonify({
        "totals": {
            "revenue": num(revenue),
            "revenue_30d": num(revenue_30d),
            "orders": Order.query.count(),
            "pending_orders": by_status["pending"],
            "customers": User.query.filter_by(role="customer").count(),
            "new_customers_30d": User.query.filter(User.role == "customer", User.created_at >= since).count(),
            "products": Product.query.filter_by(is_active=True).count(),
        },
        "series": series,
        "orders_by_status": by_status,
        "top_products": [{"name": n, "quantity": int(q or 0), "revenue": num(r)} for n, q, r in top],
        "low_stock": [{"id": p.id, "name": p.name, "stock": p.stock} for p in low_stock],
        "recent_orders": [o.to_dict(items=False, customer=True) for o in recent],
    })


# =========================================================================== products
PRODUCT_KEYS = {"name", "description", "price", "compare_at_price", "category_id", "stock",
                "image", "images", "is_active", "is_featured"}


def _product_values(data: dict, existing: Product | None = None) -> dict:
    merged = {}
    if existing is not None:
        merged = {
            "name": existing.name, "description": existing.description, "price": existing.price,
            "compare_at_price": existing.compare_at_price, "category_id": existing.category_id,
            "stock": existing.stock, "image": existing.image, "is_active": existing.is_active,
            "is_featured": existing.is_featured, "images": existing.to_dict()["images"],
        }
    merged.update({k: v for k, v in data.items() if k in PRODUCT_KEYS})

    fields = Fields(merged)
    values = {
        "name": fields.text("name", "Name", min_len=2, max_len=200),
        "description": fields.text("description", "Description", min_len=10, max_len=5000),
        "price": fields.decimal("price", "Price", minimum=Decimal("0.01")),
        "compare_at_price": fields.decimal("compare_at_price", "Compare-at price", required=False,
                                           minimum=Decimal("0.01")),
        "category_id": fields.integer("category_id", "Category", minimum=1),
        "stock": fields.integer("stock", "Stock", maximum=1_000_000),
        "image": fields.text("image", "Image", required=False, max_len=500),
        "is_active": fields.boolean("is_active", True),
        "is_featured": fields.boolean("is_featured", False),
    }
    raw_images = merged.get("images", [])
    if not isinstance(raw_images, list):
        fields.errors.setdefault("images", "Images must be a list of image URLs")
        raw_images = []
    if len(raw_images) > 12:
        fields.errors.setdefault("images", "A product can have up to 12 photos")
    images = []
    for image_url in raw_images[:12]:
        if not isinstance(image_url, str):
            fields.errors.setdefault("images", "Each gallery photo must be a URL")
            continue
        image_url = image_url.strip()
        if image_url and not image_url.startswith(("http://", "https://", "/uploads/", "/products/")):
            fields.errors.setdefault("images", "Gallery photos must use an http(s) link or a project image path")
            continue
        if image_url and image_url not in images:
            images.append(image_url)
    if values["image"] and values["image"] not in images:
        images.insert(0, values["image"])
    elif not values["image"] and images:
        values["image"] = images[0]
    values["images"] = ([values["image"]] + [url for url in images if url != values["image"]]) if values["image"] else images
    if values["image"] and not values["image"].startswith(("http://", "https://", "/uploads/", "/products/")):
        fields.errors.setdefault("image", "Image must be an http(s) link or an uploaded file")
    if values["compare_at_price"] and values["price"] and values["compare_at_price"] <= values["price"]:
        fields.errors.setdefault("compare_at_price", "Compare-at price must be higher than the price")
    if values["category_id"] and not db.session.get(Category, values["category_id"]):
        fields.errors.setdefault("category_id", "Choose an existing category")
    fields.check()
    return values


def _set_product_gallery(product: Product, images: list[str]) -> None:
    """Save all non-cover gallery photos; Product.image remains the cover."""
    cover = product.image
    product.photos[:] = [ProductPhoto(url=url, position=index)
                         for index, url in enumerate(images) if url and url != cover]


@bp.get("/admin/products")
@admin_required
def admin_list_products():
    query = Product.query
    term = request.args.get("q", "").strip()[:100]
    if term:
        pattern = like_pattern(term)
        query = query.filter(or_(Product.name.ilike(pattern, escape="\\"),
                                 Product.description.ilike(pattern, escape="\\")))
    category = request.args.get("category", "")
    if category.isdigit():
        query = query.filter(Product.category_id == int(category))
    state = request.args.get("state", "")
    low = current_app.config["LOW_STOCK_THRESHOLD"]
    if state == "active":
        query = query.filter(Product.is_active.is_(True))
    elif state == "hidden":
        query = query.filter(Product.is_active.is_(False))
    elif state == "low":
        query = query.filter(Product.stock > 0, Product.stock <= low)
    elif state == "out":
        query = query.filter(Product.stock == 0)
    query = query.order_by(Product.created_at.desc(), Product.id.desc())
    return jsonify(paginate(query, Product.to_dict, default_per_page=10, max_per_page=100))


@bp.post("/admin/products")
@admin_required
def admin_create_product():
    values = _product_values(json_body())
    product = Product(**{key: value for key, value in values.items() if key != "images"})
    db.session.add(product)
    _set_product_gallery(product, values["images"])
    db.session.commit()
    return jsonify({"product": product.to_dict()}), 201


@bp.get("/admin/products/<int:product_id>")
@admin_required
def admin_get_product(product_id):
    product = db.session.get(Product, product_id)
    if not product:
        raise ApiError("Product not found", 404)
    return jsonify({"product": product.to_dict()})


@bp.put("/admin/products/<int:product_id>")
@admin_required
def admin_update_product(product_id):
    product = db.session.get(Product, product_id)
    if not product:
        raise ApiError("Product not found", 404)
    values = _product_values(json_body(), product)
    for key, value in values.items():
        if key == "images":
            continue
        setattr(product, key, value)
    _set_product_gallery(product, values["images"])
    db.session.commit()
    return jsonify({"product": product.to_dict()})


@bp.delete("/admin/products/<int:product_id>")
@admin_required
def admin_delete_product(product_id):
    product = db.session.get(Product, product_id)
    if not product:
        raise ApiError("Product not found", 404)
    if OrderItem.query.filter_by(product_id=product_id).first():
        # Keep order history intact: hide the product instead of deleting it.
        product.is_active = False
        db.session.commit()
        return jsonify({"archived": True, "message": "Product has past orders, so it was hidden instead of deleted"})
    Review.query.filter_by(product_id=product_id).delete()
    WishlistItem.query.filter_by(product_id=product_id).delete()
    db.session.delete(product)
    db.session.commit()
    return jsonify({"archived": False, "message": "Product deleted"})


# =========================================================================== categories
def _unique_slug(name: str, ignore_id=None) -> str:
    base = slugify(name)
    slug, counter = base, 2
    while True:
        found = Category.query.filter(Category.slug == slug).first()
        if not found or found.id == ignore_id:
            return slug
        slug, counter = f"{base}-{counter}", counter + 1


def _category_values(data, existing=None):
    fields = Fields(data)
    name = fields.text("name", "Name", min_len=2, max_len=80)
    description = fields.text("description", "Description", required=False, max_len=255)
    fields.check()
    clash = Category.query.filter(func.lower(Category.name) == name.lower())
    if existing is not None:
        clash = clash.filter(Category.id != existing.id)
    if clash.first():
        raise ApiError("A category with this name already exists", 409, {"name": "Name is already used"})
    return name, description


@bp.post("/admin/categories")
@admin_required
def admin_create_category():
    name, description = _category_values(json_body())
    category = Category(name=name, description=description, slug=_unique_slug(name))
    db.session.add(category)
    db.session.commit()
    return jsonify({"category": category.to_dict(0)}), 201


@bp.put("/admin/categories/<int:category_id>")
@admin_required
def admin_update_category(category_id):
    category = db.session.get(Category, category_id)
    if not category:
        raise ApiError("Category not found", 404)
    name, description = _category_values(json_body(), category)
    if name != category.name:
        category.slug = _unique_slug(name, ignore_id=category.id)
    category.name, category.description = name, description
    db.session.commit()
    return jsonify({"category": category.to_dict(Product.query.filter_by(category_id=category.id).count())})


@bp.delete("/admin/categories/<int:category_id>")
@admin_required
def admin_delete_category(category_id):
    category = db.session.get(Category, category_id)
    if not category:
        raise ApiError("Category not found", 404)
    count = Product.query.filter_by(category_id=category_id).count()
    if count:
        raise ApiError(f"This category still has {count} product(s). Move or delete them first.", 409)
    db.session.delete(category)
    db.session.commit()
    return jsonify({"message": "Category deleted"})


# =========================================================================== orders
def _orders_query():
    query = Order.query.options(contains_eager(Order.user)).join(User, User.id == Order.user_id)
    status = request.args.get("status", "")
    if status in ORDER_STATUSES:
        query = query.filter(Order.status == status)
    payment = request.args.get("payment_status", "")
    if payment in PAYMENT_STATUSES:
        query = query.filter(Order.payment_status == payment)
    term = request.args.get("q", "").strip()[:100]
    if term:
        pattern = like_pattern(term)
        query = query.filter(or_(Order.order_number.ilike(pattern, escape="\\"),
                                 Order.shipping_name.ilike(pattern, escape="\\"),
                                 User.email.ilike(pattern, escape="\\")))
    return query.order_by(Order.created_at.desc(), Order.id.desc())


@bp.get("/admin/orders")
@admin_required
def admin_list_orders():
    return jsonify(paginate(_orders_query(), lambda o: o.to_dict(customer=True),
                            default_per_page=12, max_per_page=100))


def _csv_cell(value):
    text = "" if value is None else str(value)
    return "'" + text if text[:1] in {"=", "+", "-", "@", "\t", "\r"} else text  # spreadsheet formula guard


@bp.get("/admin/orders/export.csv")
@admin_required
def admin_export_orders():
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(["Order", "Date (UTC)", "Customer", "Email", "Phone", "City", "Status", "Payment method",
                     "Payment status", "Subtotal", "Bundle discount", "Shipping", "Total", "Items"])
    for order in _orders_query().limit(5000).all():
        items = "; ".join(f"{i.product_name} x{i.quantity}" for i in order.items)
        writer.writerow([_csv_cell(v) for v in [
            order.order_number, order.created_at.strftime("%Y-%m-%d %H:%M"), order.shipping_name,
            order.shipping_email, order.shipping_phone, order.shipping_city, order.status,
            order.payment_method, order.payment_status, order.subtotal, order.bundle_discount,
            order.shipping_fee, order.total, items]])
    return Response(buffer.getvalue(), mimetype="text/csv",
                    headers={"Content-Disposition": "attachment; filename=orders.csv"})


@bp.put("/admin/orders/<int:order_id>/status")
@admin_required
def admin_update_status(order_id):
    order = db.session.get(Order, order_id)
    if not order:
        raise ApiError("Order not found", 404)
    data = json_body()
    fields = Fields(data)
    status = fields.choice("status", ORDER_STATUSES, "Status")
    note = fields.text("note", "Note", required=False, max_len=255)
    fields.check()
    order_service.set_status(order, status, g.user, note)
    return jsonify({"order": order.to_dict(events=True, customer=True)})


@bp.put("/admin/orders/<int:order_id>/payment")
@admin_required
def admin_update_payment(order_id):
    order = db.session.get(Order, order_id)
    if not order:
        raise ApiError("Order not found", 404)
    fields = Fields(json_body())
    status = fields.choice("payment_status", ("paid", "refunded"), "Payment status")
    fields.check()
    order_service.set_payment_status(order, status, g.user)
    return jsonify({"order": order.to_dict(events=True, customer=True)})


# =========================================================================== customers
@bp.get("/admin/users")
@admin_required
def admin_list_users():
    query = User.query
    term = request.args.get("q", "").strip()[:100]
    if term:
        pattern = like_pattern(term)
        query = query.filter(or_(User.name.ilike(pattern, escape="\\"), User.email.ilike(pattern, escape="\\")))
    role = request.args.get("role", "")
    if role in {"admin", "customer"}:
        query = query.filter(User.role == role)
    query = query.order_by(User.created_at.desc(), User.id.desc())
    payload = paginate(query, User.to_dict, default_per_page=12, max_per_page=100)

    ids = [u["id"] for u in payload["items"]]
    totals = {}
    if ids:
        totals = {uid: (count, spent) for uid, count, spent in db.session.query(
            Order.user_id, func.count(Order.id), func.coalesce(func.sum(Order.total), 0))
            .filter(Order.user_id.in_(ids), Order.status != "cancelled").group_by(Order.user_id).all()}
    for item in payload["items"]:
        count, spent = totals.get(item["id"], (0, 0))
        item["orders_count"], item["total_spent"] = count, num(spent)
    return jsonify(payload)


@bp.put("/admin/users/<int:user_id>")
@admin_required
def admin_update_user(user_id):
    user = db.session.get(User, user_id)
    if not user:
        raise ApiError("User not found", 404)
    data = json_body()
    if user.id == g.user.id and (data.get("role", "admin") != "admin" or data.get("is_active") is False):
        raise ApiError("You cannot demote or disable your own account", 409)
    if "role" in data:
        if data["role"] not in {"admin", "customer"}:
            raise ApiError("Role must be admin or customer", 422, {"role": "Invalid role"})
        user.role = data["role"]
    if "is_active" in data:
        if not isinstance(data["is_active"], bool):
            raise ApiError("is_active must be true or false", 422)
        user.is_active = data["is_active"]
    db.session.commit()
    return jsonify({"user": user.to_dict()})


# =========================================================================== uploads
def _detect_image_type(head: bytes):
    for signature, ext in IMAGE_SIGNATURES:
        if head.startswith(signature):
            return ext
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp"
    return None


@bp.post("/admin/uploads")
@admin_required
def upload_image():
    file = request.files.get("file")
    if file is None or not file.filename:
        raise ApiError("Choose an image file to upload", 422)
    extension = _detect_image_type(file.stream.read(16))
    file.stream.seek(0)
    if extension is None or extension not in current_app.config["ALLOWED_IMAGE_EXTENSIONS"]:
        raise ApiError("Only PNG, JPEG, GIF and WebP images are allowed", 415)
    folder = Path(current_app.config["UPLOAD_FOLDER"])
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{secrets.token_hex(12)}.{extension}"
    file.save(folder / name)
    return jsonify({"url": f"/uploads/{name}"}), 201


# =========================================================================== payments
@bp.get("/admin/payments/status")
@admin_required
def payments_status():
    config = current_app.config
    api_url = config["PUBLIC_API_URL"]
    return jsonify({"chapa": {
        "configured": chapa.is_configured(),
        "mode": chapa.mode(),
        "webhook_secret_set": bool(config["CHAPA_WEBHOOK_SECRET"]),
        "callback_url": f"{api_url}/api/payments/chapa/callback" if api_url else None,
        "webhook_url": f"{api_url}/api/payments/chapa/webhook" if api_url else None,
        "return_url": f"{config['FRONTEND_URL']}/payment/return",
        "currency": config["CURRENCY"],
        "warnings": chapa.setup_warnings(),
    }})


@bp.post("/admin/payments/chapa/check")
@admin_required
def payments_check():
    return jsonify(chapa.check_credentials())
