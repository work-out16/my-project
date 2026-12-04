from flask import Blueprint, g, jsonify

from ..extensions import db
from ..models import Product, WishlistItem
from ..utils import ApiError, login_required

bp = Blueprint("wishlist", __name__)


@bp.get("/wishlist")
@login_required
def get_wishlist():
    items = (WishlistItem.query.filter_by(user_id=g.user.id)
             .order_by(WishlistItem.created_at.desc(), WishlistItem.id.desc()).all())
    products = [i.product for i in items if i.product and i.product.is_active]
    return jsonify({"products": [p.to_dict() for p in products], "ids": [p.id for p in products]})


@bp.post("/wishlist/<int:product_id>")
@login_required
def add_to_wishlist(product_id):
    product = db.session.get(Product, product_id)
    if not product or not product.is_active:
        raise ApiError("Product not found", 404)
    if not WishlistItem.query.filter_by(user_id=g.user.id, product_id=product_id).first():
        db.session.add(WishlistItem(user_id=g.user.id, product_id=product_id))
        db.session.commit()
    return jsonify({"message": "Added to wishlist"}), 201


@bp.delete("/wishlist/<int:product_id>")
@login_required
def remove_from_wishlist(product_id):
    WishlistItem.query.filter_by(user_id=g.user.id, product_id=product_id).delete()
    db.session.commit()
    return jsonify({"message": "Removed from wishlist"})
