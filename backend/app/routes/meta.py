from flask import Blueprint, current_app, jsonify

from ..services import chapa

bp = Blueprint("meta", __name__)


@bp.get("/health")
def health():
    return jsonify({"status": "ok", "service": "EtechStar Online Shopping System API"})


@bp.get("/config")
def public_config():
    """Settings the storefront needs (currency, shipping rules, payment methods)."""
    c = current_app.config
    return jsonify({
        "store": {"name": c["STORE_NAME"], "email": c["STORE_EMAIL"], "phone": c["STORE_PHONE"],
                  "address": c["STORE_ADDRESS"]},
        "currency": c["CURRENCY"],
        "shipping_fee": float(c["SHIPPING_FEE"]),
        "free_shipping_threshold": float(c["FREE_SHIPPING_THRESHOLD"]),
        "max_line_quantity": c["MAX_LINE_QUANTITY"],
        "low_stock_threshold": c["LOW_STOCK_THRESHOLD"],
        "demo_mode": bool(c["SEED_DEMO_DATA"] and not c["IS_PRODUCTION"]),
        "payment_methods": [
            {"id": "chapa", "label": "Pay online with Chapa",
             "description": "Telebirr, CBE Birr, M-Pesa, cards and bank transfer via Chapa.",
             "enabled": chapa.is_configured()},
            {"id": "cod", "label": "Cash on delivery",
             "description": "Pay in cash when your order arrives.", "enabled": True},
            {"id": "bank", "label": "Bank transfer",
             "description": c["BANK_INSTRUCTIONS"], "enabled": True},
        ],
    })
