from decimal import Decimal, InvalidOperation

from flask import Blueprint, g, jsonify, request
from flask_jwt_extended import get_jwt_identity, verify_jwt_in_request
from sqlalchemy import func, or_

from ..extensions import db
from ..models import Category, Order, OrderItem, Product, Review
from ..services.orders import build_quote
from ..services.promotions import BUNDLES
from ..utils import ApiError, Fields, json_body, like_pattern, login_required, paginate

bp = Blueprint("catalog", __name__)

SORTS = {
    "newest": (Product.created_at.desc(), Product.id.desc()),
    "price_asc": (Product.price.asc(), Product.id.asc()),
    "price_desc": (Product.price.desc(), Product.id.asc()),
    "name": (Product.name.asc(),),
    "rating": (Product.rating_avg.desc(), Product.rating_count.desc(), Product.id.asc()),
    "popular": (Product.rating_count.desc(), Product.id.asc()),
}


@bp.get("/bundles")
def list_bundles():
    names = {name for bundle in BUNDLES for name in bundle["product_names"]}
    products = {}
    for product in Product.query.filter(Product.is_active.is_(True), Product.name.in_(names)).all():
        products.setdefault(product.name, []).append(product)
    bundles = []
    for bundle in BUNDLES:
        matches = [products.get(name, []) for name in bundle["product_names"]]
        if any(len(found) != 1 for found in matches):
            continue
        items = [found[0] for found in matches]
        subtotal = sum((product.price for product in items), Decimal("0.00"))
        saving = min(bundle["saving"], subtotal)
        bundles.append({
            "id": bundle["id"],
            "name": bundle["name"],
            "description": bundle["description"],
            "saving": float(saving),
            "price": float(max(Decimal("0.00"), subtotal - saving)),
            "available": all(product.stock > 0 for product in items),
            "products": [product.to_dict() for product in items],
        })
    return jsonify({"bundles": bundles})


def _decimal_arg(name):
    raw = request.args.get(name, "").strip()
    if not raw:
        return None
    try:
        value = Decimal(raw)
        return value if value.is_finite() else None
    except InvalidOperation:
        return None


@bp.get("/categories")
def list_categories():
    counts = dict(
        db.session.query(Product.category_id, func.count(Product.id))
        .filter(Product.is_active.is_(True)).group_by(Product.category_id).all()
    )
    categories = Category.query.order_by(Category.name).all()
    products = (Product.query.filter(Product.is_active.is_(True))
                .order_by(Product.is_featured.desc(), Product.rating_count.desc(), Product.updated_at.desc()).all())
    galleries = {}
    products_by_category = {}
    for product in products:
        products_by_category.setdefault(product.category_id, []).append(product)
    # Show different products first, then use their alternate views to fill sparse categories.
    for category_id, category_products in products_by_category.items():
        photos = []
        for product in category_products:
            if product.image and product.image not in photos:
                photos.append(product.image)
                if len(photos) == 3:
                    break
        if len(photos) < 3:
            for product in category_products:
                for photo in product.photos:
                    if photo.url not in photos:
                        photos.append(photo.url)
                        if len(photos) == 3:
                            break
                if len(photos) == 3:
                    break
        galleries[category_id] = photos
    items = []
    for category in categories:
        item = category.to_dict(counts.get(category.id, 0))
        item["images"] = galleries.get(category.id, [])
        items.append(item)
    return jsonify({"categories": items})


@bp.get("/products")
def list_products():
    query = Product.query.filter(Product.is_active.is_(True))

    term = request.args.get("q", "").strip()[:100]
    if term:
        pattern = like_pattern(term)
        query = query.filter(or_(Product.name.ilike(pattern, escape="\\"),
                                 Product.description.ilike(pattern, escape="\\")))

    category = request.args.get("category", "").strip()
    if category:
        if category.isdigit():
            query = query.filter(Product.category_id == int(category))
        else:
            query = query.filter(Product.category_id.in_(db.select(Category.id).where(Category.slug == category)))

    low, high = _decimal_arg("min_price"), _decimal_arg("max_price")
    if low is not None:
        query = query.filter(Product.price >= low)
    if high is not None:
        query = query.filter(Product.price <= high)
    if request.args.get("in_stock") in {"1", "true"}:
        query = query.filter(Product.stock > 0)
    if request.args.get("featured") in {"1", "true"}:
        query = query.filter(Product.is_featured.is_(True))
    if request.args.get("on_sale") in {"1", "true"}:
        query = query.filter(Product.compare_at_price.isnot(None), Product.compare_at_price > Product.price)

    query = query.order_by(*SORTS.get(request.args.get("sort", "newest"), SORTS["newest"]))
    return jsonify(paginate(query, Product.to_dict, default_per_page=12, max_per_page=48))


def _active_product_or_404(product_id):
    product = db.session.get(Product, product_id)
    if not product or not product.is_active:
        raise ApiError("Product not found", 404)
    return product


@bp.get("/products/<int:product_id>")
def get_product(product_id):
    product = _active_product_or_404(product_id)
    rows = (db.session.query(Review.rating, func.count(Review.id))
            .filter(Review.product_id == product_id).group_by(Review.rating).all())
    breakdown = {str(star): 0 for star in range(5, 0, -1)}
    breakdown.update({str(rating): count for rating, count in rows})
    return jsonify({"product": product.to_dict(), "rating_breakdown": breakdown})


@bp.get("/products/<int:product_id>/related")
def related_products(product_id):
    product = _active_product_or_404(product_id)
    related = (Product.query.filter(Product.is_active.is_(True), Product.id != product.id,
                                    Product.category_id == product.category_id)
               .order_by(Product.is_featured.desc(), Product.rating_avg.desc()).limit(4).all())
    if len(related) < 4:
        taken = [p.id for p in related] + [product.id]
        related += (Product.query.filter(Product.is_active.is_(True), Product.id.notin_(taken))
                    .order_by(Product.is_featured.desc(), Product.rating_count.desc())
                    .limit(4 - len(related)).all())
    return jsonify({"products": [p.to_dict() for p in related]})


# --------------------------------------------------------------------------- reviews
def refresh_rating(product: Product) -> None:
    avg, count = db.session.query(func.avg(Review.rating), func.count(Review.id)).filter(
        Review.product_id == product.id).one()
    product.rating_avg = round(float(avg or 0), 2)
    product.rating_count = count or 0


@bp.get("/products/<int:product_id>/reviews")
def list_reviews(product_id):
    _active_product_or_404(product_id)
    query = Review.query.filter_by(product_id=product_id).order_by(Review.created_at.desc(), Review.id.desc())
    payload = paginate(query, Review.to_dict, default_per_page=6, max_per_page=30)
    payload["mine"] = None
    try:
        verify_jwt_in_request(optional=True)
        identity = get_jwt_identity()
        if identity:
            mine = Review.query.filter_by(product_id=product_id, user_id=int(identity)).first()
            payload["mine"] = mine.to_dict() if mine else None
    except Exception:  # noqa: BLE001 - invalid optional token: treat as anonymous
        pass
    return jsonify(payload)


@bp.post("/products/<int:product_id>/reviews")
@login_required
def save_review(product_id):
    product = _active_product_or_404(product_id)
    fields = Fields(json_body())
    rating = fields.integer("rating", "Rating", minimum=1, maximum=5)
    title = fields.text("title", "Title", required=False, max_len=120)
    comment = fields.text("comment", "Review", required=False, max_len=2000)
    fields.check()

    purchased = (db.session.query(OrderItem.id).join(Order, Order.id == OrderItem.order_id)
                 .filter(Order.user_id == g.user.id, OrderItem.product_id == product_id,
                         Order.status != "cancelled").first() is not None)
    review = Review.query.filter_by(product_id=product_id, user_id=g.user.id).first()
    created = review is None
    if created:
        review = Review(product_id=product_id, user_id=g.user.id)
        db.session.add(review)
    review.rating, review.title, review.comment, review.verified_purchase = rating, title, comment, purchased
    db.session.flush()
    refresh_rating(product)
    db.session.commit()
    return jsonify({"review": review.to_dict(), "product": product.to_dict()}), 201 if created else 200


@bp.delete("/reviews/<int:review_id>")
@login_required
def delete_review(review_id):
    review = db.session.get(Review, review_id)
    if not review:
        raise ApiError("Review not found", 404)
    if review.user_id != g.user.id and not g.user.is_admin:
        raise ApiError("You can only delete your own reviews", 403)
    product = db.session.get(Product, review.product_id)
    db.session.delete(review)
    db.session.flush()
    if product:
        refresh_rating(product)
    db.session.commit()
    return jsonify({"message": "Review deleted"})


# --------------------------------------------------------------------------- cart
@bp.post("/cart/validate")
def validate_cart():
    """Refresh a cart with current prices, stock and shipping (used by the cart page)."""
    return jsonify(build_quote(json_body().get("items")))
