"""Chapa payment gateway integration (https://developer.chapa.co).

Flow: the order is created first, then the server initialises a Chapa transaction and
the customer is redirected to Chapa's hosted checkout. The payment is only trusted after
the server verifies the transaction with Chapa itself (amount, currency and status).
"""
import hashlib
import hmac
import http.client
import json
import re
import socket
import ssl
import time
from decimal import Decimal, InvalidOperation
from urllib import request as urlrequest
from urllib.error import HTTPError, URLError
from urllib.parse import quote

from flask import current_app

from ..extensions import db
from ..models import Order
from . import orders as order_service

TX_REF_RE = re.compile(r"^ESO(\d+)-[0-9a-f]{12}$")
PHONE_RE = re.compile(r"^(09|07)\d{8}$")


class ChapaError(Exception):
    def __init__(self, message, status=502, fields=None):
        super().__init__(message)
        self.message = message
        self.status = status
        self.fields = fields  # e.g. {"email": ["validation.email"]} when Chapa rejects specific fields


def is_configured() -> bool:
    return bool(current_app.config.get("CHAPA_SECRET_KEY"))


def mode() -> str | None:
    """'test' for CHASECK_TEST-… keys, 'live' for CHASECK-… keys, None when not configured."""
    key = current_app.config.get("CHAPA_SECRET_KEY", "")
    if not key:
        return None
    return "test" if key.upper().startswith("CHASECK_TEST") else "live"


def check_credentials() -> dict:
    """Ask Chapa about a reference that cannot exist: 400/404 means the key was accepted, 401/403 rejected it."""
    if not is_configured():
        return {"ok": False, "message": "CHAPA_SECRET_KEY is not set in backend/.env"}
    try:
        _call("GET", "/transaction/verify/es-credentials-check")
    except ChapaError as error:
        if error.status in (401, 403):
            return {"ok": False, "message": "Chapa rejected the secret key. Copy the full key from your Chapa dashboard."}
        if error.status in (400, 404):
            return {"ok": True, "message": f"Chapa accepted the secret key ({mode()} mode)."}
        return {"ok": False, "message": error.message}
    return {"ok": True, "message": f"Chapa accepted the secret key ({mode()} mode)."}


def setup_warnings() -> list[str]:
    config = current_app.config
    if not is_configured():
        return ["Online payment is disabled. Add CHAPA_SECRET_KEY to backend/.env and restart the server."]
    warnings = []
    if not config.get("PUBLIC_API_URL"):
        warnings.append("PUBLIC_API_URL is empty, so Chapa cannot call your server. Customers are still confirmed when "
                        "they return to the shop, but payments are missed if they close the browser early.")
    if not config.get("CHAPA_WEBHOOK_SECRET"):
        warnings.append("CHAPA_WEBHOOK_SECRET is empty. Add the webhook secret from the Chapa dashboard so webhook calls are signed and verified.")
    if mode() == "live" and not config["FRONTEND_URL"].startswith("https://"):
        warnings.append("Live payments should run over HTTPS. Set FRONTEND_URL to your https:// address.")
    return warnings


def _reason(error: BaseException) -> str:
    """A short, human reason for a network failure."""
    inner = getattr(error, "reason", None) or error
    text = str(inner)
    if isinstance(inner, ssl.SSLError) or "CERTIFICATE_VERIFY_FAILED" in text:
        return ("the security certificate could not be verified - an antivirus, VPN or proxy may be "
                "intercepting secure connections")
    if isinstance(inner, socket.gaierror):
        return "internet or DNS lookup failed"
    if isinstance(inner, (TimeoutError, socket.timeout)):
        return "the request timed out"
    if isinstance(inner, ConnectionRefusedError):
        return "the connection was refused"
    if isinstance(inner, ConnectionResetError):
        return "the connection was reset"
    return type(inner).__name__


def _tls_context(strict: bool) -> ssl.SSLContext:
    context = ssl.create_default_context()
    if not strict:  # Python 3.13+ is stricter about certificate details; still verifies chain and host name
        context.verify_flags &= ~getattr(ssl, "VERIFY_X509_STRICT", 0)
    return context


def _call(method: str, path: str, payload: dict | None = None) -> dict:
    config = current_app.config
    if not is_configured():
        raise ChapaError("Online payment is not configured", 503)
    request = urlrequest.Request(
        config["CHAPA_BASE_URL"] + path,
        data=json.dumps(payload).encode() if payload is not None else None,
        method=method,
        headers={
            "Authorization": f"Bearer {config['CHAPA_SECRET_KEY']}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
    )
    # Reads (GET) are safe to repeat, so a flaky connection gets a few tries.
    # A POST is sent once: repeating it could create a second payment.
    attempts = 3 if method == "GET" else 1
    strict = True
    last_error: BaseException | None = None
    body = None
    for attempt in range(1, attempts + 1):
        try:
            with urlrequest.urlopen(request, timeout=20, context=_tls_context(strict)) as response:
                body = response.read()
            break
        except HTTPError as error:
            try:
                payload = json.loads(error.read())
            except ValueError:
                payload = None
            if not isinstance(payload, dict):
                # Not a Chapa answer (a firewall, VPN, proxy or captive portal replied instead).
                raise ChapaError("Could not reach Chapa: the request was blocked or answered by something else. "
                                 "Check your internet connection, firewall or VPN.", 502)
            message = payload.get("message")
            fields = message if isinstance(message, dict) else None
            if fields is not None:
                details = "; ".join(f"{name}: {', '.join(map(str, p)) if isinstance(p, list) else p}" for name, p in fields.items())
                message = f"Chapa did not accept the order details ({details})."
            raise ChapaError(message or f"Chapa returned HTTP {error.code}", error.code, fields)
        except (URLError, TimeoutError, OSError, http.client.HTTPException) as error:
            last_error = error
            current_app.logger.warning("Chapa %s %s failed (attempt %s of %s): %r", method, path, attempt, attempts, error)
            if "CERTIFICATE_VERIFY_FAILED" in str(error) or isinstance(getattr(error, "reason", None), ssl.SSLCertVerificationError):
                strict = False
            if attempt < attempts:
                time.sleep(attempt)
    if body is None:
        raise ChapaError(f"Could not reach Chapa ({_reason(last_error)}). Please try again in a moment.", 502)
    try:
        return json.loads(body)
    except ValueError:
        raise ChapaError("Unexpected response from Chapa", 502)


def normalize_phone(phone: str) -> str | None:
    digits = re.sub(r"[^\d+]", "", phone or "")
    if digits.startswith("+251"):
        digits = "0" + digits[4:]
    elif digits.startswith("251") and len(digits) == 12:
        digits = "0" + digits[3:]
    return digits if PHONE_RE.match(digits) else None


def start_payment(order: Order, return_base: str | None = None) -> str:
    """Create a fresh Chapa transaction for the order and return the checkout URL.

    return_base is the shop address the customer is using (checked against an allow-list by the caller);
    it falls back to FRONTEND_URL.
    """
    config = current_app.config
    order.tx_ref = order_service.new_tx_ref(order)
    order_service.add_event(order, order.status, f"Chapa payment started ({order.tx_ref})")
    db.session.commit()

    names = order.shipping_name.split()
    payload = {
        "amount": str(order.total),
        "currency": config["CURRENCY"],
        "email": order.shipping_email,
        "first_name": names[0] if names else "Customer",
        "tx_ref": order.tx_ref,
        "return_url": f"{(return_base or config['FRONTEND_URL']).rstrip('/')}/payment/return?tx_ref={order.tx_ref}",
        "customization": {"title": "EtechStar Shop", "description": f"Order {order.order_number}"},
    }
    if len(names) > 1:
        payload["last_name"] = " ".join(names[1:])
    phone = normalize_phone(order.shipping_phone)
    if phone:
        payload["phone_number"] = phone
    if config.get("PUBLIC_API_URL"):
        payload["callback_url"] = f"{config['PUBLIC_API_URL']}/api/payments/chapa/callback"

    try:
        return _initialize(payload)
    except ChapaError as error:
        if not (error.fields and "email" in error.fields):
            raise
    # Chapa's email check is stricter than ours (for example it can look up the mail server of the domain).
    # The email is optional for Chapa, so retry without it, then with the configured fallback address.
    without_email = {key: value for key, value in payload.items() if key != "email"}
    try:
        return _initialize(without_email)
    except ChapaError as error:
        fallback = config.get("CHAPA_FALLBACK_EMAIL")
        if fallback and error.fields and "email" in error.fields:
            return _initialize({**without_email, "email": fallback})
        if error.fields and "email" in error.fields:
            raise ChapaError("Chapa requires a valid, reachable email address for this payment. "
                             "Use a real email address on your account, or set CHAPA_FALLBACK_EMAIL in backend/.env.",
                             error.status, error.fields)
        raise


def _initialize(payload: dict) -> str:
    data = _call("POST", "/transaction/initialize", payload)
    checkout_url = (data.get("data") or {}).get("checkout_url")
    if data.get("status") != "success" or not checkout_url:
        raise ChapaError(str(data.get("message") or "Chapa could not start the payment"))
    return checkout_url


def verify(tx_ref: str) -> dict:
    try:
        data = _call("GET", f"/transaction/verify/{quote(tx_ref, safe='')}")
    except ChapaError as error:
        if error.status in (400, 404):  # unknown / not yet paid
            return {"status": "pending"}
        raise
    return data.get("data") or {}


def known_refs(order: Order) -> list[str]:
    """Every payment reference started for this order, newest first."""
    refs = [order.tx_ref] if order.tx_ref else []
    for event in reversed(order.events):
        refs += re.findall(r"ESO\d+-[0-9a-f]{12}", event.note or "")
    return list(dict.fromkeys(refs))


def check_order(order: Order):
    """Ask Chapa about each payment started for the order. Returns (order, outcome)."""
    if order.payment_status == "paid":
        return order, "paid"
    outcome = "pending"
    for ref in known_refs(order):
        _, result = confirm_payment(ref)
        if result == "paid":
            return order, "paid"
        if result == "failed":
            outcome = "failed" if outcome != "pending" or len(known_refs(order)) == 1 else outcome
    return order, outcome


def confirm_payment(tx_ref: str):
    """Verify a transaction with Chapa and mark the order paid. Returns (order, outcome)."""
    match = TX_REF_RE.match(tx_ref or "")
    if not match:
        raise ChapaError("Unknown payment reference", 404)
    order = db.session.get(Order, int(match.group(1)))
    if order is None or order.payment_method != "chapa":
        raise ChapaError("Order not found for this payment", 404)
    if order.payment_status == "paid":
        return order, "paid"

    data = verify(tx_ref)
    status = str(data.get("status", "")).lower()
    if status != "success":
        return order, "failed" if status in {"failed", "cancelled", "canceled"} else "pending"

    try:
        paid_amount = Decimal(str(data.get("amount")))
    except (InvalidOperation, TypeError):
        raise ChapaError("Chapa returned an invalid amount", 502)
    currency = str(data.get("currency", "")).upper()
    if currency != current_app.config["CURRENCY"] or paid_amount < order.total:
        raise ChapaError("The paid amount does not match the order total", 409)

    reference = str(data.get("reference") or data.get("ref_id") or tx_ref)
    order_service.mark_paid(order, reference=reference, note="Paid online with Chapa")
    return order, "paid"


def valid_signature(raw_body: bytes, headers) -> bool:
    config = current_app.config
    secrets = [s for s in (config.get("CHAPA_WEBHOOK_SECRET"), config.get("CHAPA_SECRET_KEY")) if s]
    provided = [v for v in (headers.get("x-chapa-signature"), headers.get("Chapa-Signature")) if v]
    for secret in secrets:
        digest = hmac.new(secret.encode(), raw_body, hashlib.sha256).hexdigest()
        if any(hmac.compare_digest(digest, value) for value in provided):
            return True
    return False
