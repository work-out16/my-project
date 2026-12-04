import json

from flask import Blueprint, g, jsonify, request

from ..models import Order
from ..services import chapa
from ..utils import ApiError, json_body, login_required

bp = Blueprint("payments", __name__)


def _confirm(tx_ref):
    try:
        return chapa.confirm_payment(tx_ref)
    except chapa.ChapaError as error:
        raise ApiError(error.message, error.status if 400 <= error.status < 600 else 502)


@bp.post("/payments/chapa/verify")
@login_required
def verify_payment():
    """Called by the web app when the customer returns from Chapa's checkout page."""
    tx_ref = str(json_body().get("tx_ref") or "").strip()
    order, outcome = _confirm(tx_ref)
    if order.user_id != g.user.id and not g.user.is_admin:
        raise ApiError("Order not found", 404)
    return jsonify({"outcome": outcome, "paid": outcome == "paid", "order": order.to_dict(events=True)})


@bp.get("/payments/chapa/callback")
def callback():
    """Server-to-server callback URL (Chapa calls it with ?trx_ref=...)."""
    tx_ref = request.args.get("trx_ref") or request.args.get("tx_ref") or ""
    order, outcome = _confirm(tx_ref)
    return jsonify({"status": outcome, "order_id": order.id})


@bp.post("/payments/chapa/webhook")
def webhook():
    raw = request.get_data()
    if not chapa.valid_signature(raw, request.headers):
        raise ApiError("Invalid signature", 401)
    try:
        payload = json.loads(raw or b"{}")
    except ValueError:
        raise ApiError("Invalid payload", 400)
    tx_ref = str(payload.get("tx_ref") or payload.get("trx_ref") or "")
    _, outcome = _confirm(tx_ref)  # never trust the payload: re-verify with Chapa
    return jsonify({"status": outcome})
