from flask import Blueprint, current_app, g, jsonify, request

from ..extensions import db
from ..models import Order, ORDER_STATUSES
from ..services import chapa
from ..services import orders as order_service
from ..utils import ApiError, Fields, json_body, login_required, paginate

bp = Blueprint("orders", __name__)


def _get_order(order_id: int) -> Order:
    order = db.session.get(Order, order_id)
    if not order or (order.user_id != g.user.id and not g.user.is_admin):
        raise ApiError("Order not found", 404)  # same answer for "not yours" and "missing"
    return order


def _return_base(data) -> str | None:
    """The shop address the customer is browsing (sent by the web app), if it is one we know."""
    origin = str((data or {}).get("return_origin") or "").strip().rstrip("/")
    if not origin:
        return None
    config = current_app.config
    allowed = {o.rstrip("/") for o in config["CORS_ORIGINS"]}
    allowed |= {config["FRONTEND_URL"].rstrip("/"), request.host_url.rstrip("/")}
    return origin if origin in allowed else None


def _start_chapa(order: Order, return_base: str | None = None) -> dict:
    try:
        return {"checkout_url": chapa.start_payment(order, return_base), "error": None}
    except chapa.ChapaError as error:
        return {"checkout_url": None, "error": error.message}


@bp.post("/orders")
@login_required
def create_order():
    data = json_body()
    shipping_data = data.get("shipping")
    if not isinstance(shipping_data, dict):
        raise ApiError("Shipping details are required", 422, {"shipping": "Shipping details are required"})

    fields = Fields(shipping_data)
    shipping = {
        "name": fields.text("name", "Full name", min_len=2, max_len=120),
        "email": fields.email(),
        "phone": fields.text("phone", "Phone", min_len=7, max_len=30),
        "address": fields.text("address", "Street address", min_len=3, max_len=255),
        "city": fields.text("city", "City", min_len=2, max_len=100),
    }
    top = Fields(data)
    methods = {m["id"] for m in _enabled_methods()}
    method = top.choice("payment_method", tuple(methods), "Payment method")
    notes = top.text("notes", "Notes", required=False, max_len=500)
    errors = {**{f"shipping.{k}": v for k, v in fields.errors.items()}, **top.errors}
    if errors:
        raise ApiError("Please correct the highlighted fields", 422, errors)

    order = order_service.place_order(g.user, data.get("items"), shipping, method, notes)
    payment = _start_chapa(order, _return_base(data)) if method == "chapa" else None
    return jsonify({"order": order.to_dict(events=True), "payment": payment}), 201


def _enabled_methods():
    methods = [{"id": "cod"}, {"id": "bank"}]
    if chapa.is_configured():
        methods.insert(0, {"id": "chapa"})
    return methods


@bp.get("/orders")
@login_required
def list_orders():
    query = Order.query.filter_by(user_id=g.user.id)
    status = request.args.get("status")
    if status in ORDER_STATUSES:
        query = query.filter(Order.status == status)
    query = query.order_by(Order.created_at.desc(), Order.id.desc())
    return jsonify(paginate(query, lambda o: o.to_dict(), default_per_page=10, max_per_page=50))


@bp.get("/orders/<int:order_id>")
@login_required
def get_order(order_id):
    order = _get_order(order_id)
    return jsonify({"order": order.to_dict(events=True, customer=g.user.is_admin)})


@bp.post("/orders/<int:order_id>/cancel")
@login_required
def cancel_order(order_id):
    order = order_service.cancel_by_customer(_get_order(order_id), g.user)
    return jsonify({"order": order.to_dict(events=True)})


@bp.post("/orders/<int:order_id>/pay")
@login_required
def pay_order(order_id):
    order = _get_order(order_id)
    if order.payment_method != "chapa" or order.payment_status != "unpaid" or order.status != "pending":
        raise ApiError("This order cannot be paid online", 409)
    payment = _start_chapa(order, _return_base(request.get_json(silent=True)))
    if not payment["checkout_url"]:
        raise ApiError(payment["error"] or "Could not start the payment", 502)
    return jsonify({"payment": payment})


@bp.post("/orders/<int:order_id>/check-payment")
@login_required
def check_payment(order_id):
    """Customer paid but the shop did not hear back? Ask Chapa directly (safe to repeat)."""
    order = _get_order(order_id)
    if order.payment_method != "chapa":
        raise ApiError("This order is not paid online", 409)
    try:
        order, outcome = chapa.check_order(order)
    except chapa.ChapaError as error:
        raise ApiError(error.message, error.status if 400 <= error.status < 600 else 502)
    return jsonify({"outcome": outcome, "paid": outcome == "paid", "order": order.to_dict(events=True)})
