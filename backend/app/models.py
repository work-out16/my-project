"""Database models."""
from datetime import datetime, timezone
from decimal import Decimal

from sqlalchemy import UniqueConstraint

from .extensions import db

ORDER_STATUSES = ("pending", "approved", "processing", "shipped", "delivered", "cancelled")
PAYMENT_STATUSES = ("unpaid", "paid", "refunded")
PAYMENT_METHODS = ("chapa", "cod", "bank")

# Allowed status changes (a cancelled or delivered order is final).
STATUS_TRANSITIONS = {
    "pending": {"approved", "cancelled"},
    "approved": {"processing", "cancelled"},
    "processing": {"shipped", "cancelled"},
    "shipped": {"delivered"},
    "delivered": set(),
    "cancelled": set(),
}


def utcnow() -> datetime:
    """Naive UTC timestamp (stored as UTC everywhere)."""
    return datetime.now(timezone.utc).replace(tzinfo=None)


def iso(value):
    return value.isoformat() + "Z" if value else None


def num(value) -> float:
    return float(Decimal(value or 0).quantize(Decimal("0.01")))


class User(db.Model):
    __tablename__ = "users"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    email = db.Column(db.String(190), unique=True, nullable=False, index=True)
    phone = db.Column(db.String(30))
    password_hash = db.Column(db.String(255), nullable=False)
    role = db.Column(db.String(20), nullable=False, default="customer")
    is_active = db.Column(db.Boolean, nullable=False, default=True)
    avatar_url = db.Column(db.String(500))
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    @property
    def is_admin(self) -> bool:
        return self.role == "admin"

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "email": self.email,
            "phone": self.phone,
            "role": self.role,
            "avatar_url": self.avatar_url,
            "is_active": self.is_active,
            "created_at": iso(self.created_at),
        }


class Category(db.Model):
    __tablename__ = "categories"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(80), unique=True, nullable=False)
    slug = db.Column(db.String(100), unique=True, nullable=False, index=True)
    description = db.Column(db.String(255))
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    products = db.relationship("Product", back_populates="category")

    def to_dict(self, product_count=None):
        data = {"id": self.id, "name": self.name, "slug": self.slug, "description": self.description}
        if product_count is not None:
            data["product_count"] = product_count
        return data


class Product(db.Model):
    __tablename__ = "products"

    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(200), nullable=False, index=True)
    description = db.Column(db.Text, nullable=False)
    price = db.Column(db.Numeric(12, 2), nullable=False)
    compare_at_price = db.Column(db.Numeric(12, 2))
    category_id = db.Column(db.Integer, db.ForeignKey("categories.id"), nullable=False, index=True)
    stock = db.Column(db.Integer, nullable=False, default=0)
    image = db.Column(db.String(500))
    is_active = db.Column(db.Boolean, nullable=False, default=True, index=True)
    is_featured = db.Column(db.Boolean, nullable=False, default=False)
    rating_avg = db.Column(db.Numeric(3, 2), nullable=False, default=0)
    rating_count = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)

    category = db.relationship("Category", back_populates="products", lazy="joined")
    photos = db.relationship(
        "ProductPhoto", back_populates="product", cascade="all, delete-orphan",
        order_by="ProductPhoto.position", lazy="selectin",
    )

    def to_dict(self):
        discount = 0
        if self.compare_at_price and self.compare_at_price > self.price:
            discount = int(round((1 - self.price / self.compare_at_price) * 100))
        return {
            "id": self.id,
            "name": self.name,
            "description": self.description,
            "price": num(self.price),
            "compare_at_price": num(self.compare_at_price) if self.compare_at_price else None,
            "discount_percent": discount,
            "category_id": self.category_id,
            "category": self.category.name if self.category else None,
            "category_slug": self.category.slug if self.category else None,
            "stock": self.stock,
            "image": self.image,
            "images": list(dict.fromkeys(
                [url for url in [self.image, *(photo.url for photo in self.photos)] if url]
            )),
            "is_active": self.is_active,
            "is_featured": self.is_featured,
            "rating_avg": float(self.rating_avg or 0),
            "rating_count": self.rating_count or 0,
            "created_at": iso(self.created_at),
        }


class ProductPhoto(db.Model):
    """Additional product-gallery photos; the legacy Product.image remains the cover."""

    __tablename__ = "product_photos"
    __table_args__ = (UniqueConstraint("product_id", "url", name="uq_product_photo_url"),)

    id = db.Column(db.Integer, primary_key=True)
    product_id = db.Column(db.Integer, db.ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    url = db.Column(db.String(500), nullable=False)
    position = db.Column(db.Integer, nullable=False, default=0)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    product = db.relationship("Product", back_populates="photos")


class Review(db.Model):
    __tablename__ = "reviews"
    __table_args__ = (UniqueConstraint("user_id", "product_id", name="uq_review_user_product"),)

    id = db.Column(db.Integer, primary_key=True)
    product_id = db.Column(db.Integer, db.ForeignKey("products.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    rating = db.Column(db.Integer, nullable=False)
    title = db.Column(db.String(120))
    comment = db.Column(db.Text)
    verified_purchase = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    user = db.relationship("User", lazy="joined")

    def to_dict(self):
        parts = (self.user.name if self.user else "Customer").split()
        display = parts[0] + (f" {parts[-1][0]}." if len(parts) > 1 else "")
        return {
            "id": self.id,
            "product_id": self.product_id,
            "user_id": self.user_id,
            "author": display,
            "rating": self.rating,
            "title": self.title,
            "comment": self.comment,
            "verified_purchase": self.verified_purchase,
            "created_at": iso(self.created_at),
        }


class WishlistItem(db.Model):
    __tablename__ = "wishlist_items"
    __table_args__ = (UniqueConstraint("user_id", "product_id", name="uq_wishlist_user_product"),)

    id = db.Column(db.Integer, primary_key=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = db.Column(db.Integer, db.ForeignKey("products.id", ondelete="CASCADE"), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    product = db.relationship("Product", lazy="joined")


class Order(db.Model):
    __tablename__ = "orders"

    id = db.Column(db.Integer, primary_key=True)
    order_number = db.Column(db.String(30), unique=True, index=True)
    user_id = db.Column(db.Integer, db.ForeignKey("users.id"), nullable=False, index=True)
    status = db.Column(db.String(20), nullable=False, default="pending", index=True)
    payment_method = db.Column(db.String(20), nullable=False, default="cod")
    payment_status = db.Column(db.String(20), nullable=False, default="unpaid")
    tx_ref = db.Column(db.String(80), index=True)
    payment_reference = db.Column(db.String(120))
    subtotal = db.Column(db.Numeric(12, 2), nullable=False, default=0)
    shipping_fee = db.Column(db.Numeric(12, 2), nullable=False, default=0)
    total = db.Column(db.Numeric(12, 2), nullable=False, default=0)
    shipping_name = db.Column(db.String(120), nullable=False)
    shipping_email = db.Column(db.String(190), nullable=False)
    shipping_phone = db.Column(db.String(30), nullable=False)
    shipping_address = db.Column(db.String(255), nullable=False)
    shipping_city = db.Column(db.String(100), nullable=False)
    notes = db.Column(db.String(500))
    stock_released = db.Column(db.Boolean, nullable=False, default=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow, index=True)
    updated_at = db.Column(db.DateTime, nullable=False, default=utcnow, onupdate=utcnow)
    paid_at = db.Column(db.DateTime)

    user = db.relationship("User", backref=db.backref("orders", lazy=True))
    items = db.relationship(
        "OrderItem", back_populates="order", cascade="all, delete-orphan",
        lazy="selectin", order_by="OrderItem.id",
    )
    events = db.relationship(
        "OrderEvent", back_populates="order", cascade="all, delete-orphan",
        order_by="OrderEvent.id",
    )
    promotions = db.relationship(
        "OrderPromotion", back_populates="order", cascade="all, delete-orphan",
        order_by="OrderPromotion.id", lazy="selectin",
    )

    @property
    def item_count(self) -> int:
        return sum(item.quantity for item in self.items)

    @property
    def bundle_discount(self) -> Decimal:
        return sum((promotion.total_saving for promotion in self.promotions), Decimal("0.00"))

    def to_dict(self, items=True, events=False, customer=False):
        data = {
            "id": self.id,
            "order_number": self.order_number,
            "status": self.status,
            "payment_method": self.payment_method,
            "payment_status": self.payment_status,
            "subtotal": num(self.subtotal),
            "bundle_discount": num(self.bundle_discount),
            "shipping_fee": num(self.shipping_fee),
            "total": num(self.total),
            "bundles": [promotion.to_dict() for promotion in self.promotions],
            "item_count": self.item_count,
            "shipping": {
                "name": self.shipping_name,
                "email": self.shipping_email,
                "phone": self.shipping_phone,
                "address": self.shipping_address,
                "city": self.shipping_city,
            },
            "notes": self.notes,
            "created_at": iso(self.created_at),
            "updated_at": iso(self.updated_at),
            "paid_at": iso(self.paid_at),
        }
        if items:
            data["items"] = [item.to_dict() for item in self.items]
        if events:
            data["events"] = [event.to_dict() for event in self.events]
        if customer and self.user:
            data["customer"] = {"id": self.user.id, "name": self.user.name, "email": self.user.email}
        return data


class OrderItem(db.Model):
    __tablename__ = "order_items"

    id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(db.Integer, db.ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    product_id = db.Column(db.Integer, db.ForeignKey("products.id", ondelete="SET NULL"), nullable=True)
    product_name = db.Column(db.String(200), nullable=False)
    product_image = db.Column(db.String(500))
    unit_price = db.Column(db.Numeric(12, 2), nullable=False)
    quantity = db.Column(db.Integer, nullable=False, default=1)

    order = db.relationship("Order", back_populates="items")

    def to_dict(self):
        return {
            "id": self.id,
            "product_id": self.product_id,
            "product_name": self.product_name,
            "product_image": self.product_image,
            "unit_price": num(self.unit_price),
            "quantity": self.quantity,
            "line_total": num(Decimal(self.unit_price) * self.quantity),
        }


class OrderEvent(db.Model):
    """Status history shown as the order timeline."""

    __tablename__ = "order_events"

    id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(db.Integer, db.ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    status = db.Column(db.String(20), nullable=False)
    note = db.Column(db.String(255))
    actor_id = db.Column(db.Integer, db.ForeignKey("users.id", ondelete="SET NULL"))
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)

    order = db.relationship("Order", back_populates="events")

    def to_dict(self):
        return {"id": self.id, "status": self.status, "note": self.note, "created_at": iso(self.created_at)}


class OrderPromotion(db.Model):
    """Bundle savings captured on an order so its pricing remains auditable."""

    __tablename__ = "order_promotions"

    id = db.Column(db.Integer, primary_key=True)
    order_id = db.Column(db.Integer, db.ForeignKey("orders.id", ondelete="CASCADE"), nullable=False, index=True)
    bundle_id = db.Column(db.String(80), nullable=False)
    bundle_name = db.Column(db.String(120), nullable=False)
    quantity = db.Column(db.Integer, nullable=False)
    saving = db.Column(db.Numeric(12, 2), nullable=False)

    order = db.relationship("Order", back_populates="promotions")

    @property
    def total_saving(self):
        return Decimal(self.saving) * self.quantity

    def to_dict(self):
        return {
            "id": self.bundle_id,
            "name": self.bundle_name,
            "quantity": self.quantity,
            "saving": num(self.saving),
            "total_saving": num(self.total_saving),
        }


class SeedMarker(db.Model):
    """Records one-time catalog expansions so intentionally deleted samples stay deleted."""

    __tablename__ = "seed_markers"

    key = db.Column(db.String(80), primary_key=True)
    version = db.Column(db.String(40), nullable=False)
    created_at = db.Column(db.DateTime, nullable=False, default=utcnow)
