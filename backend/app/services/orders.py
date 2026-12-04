"""Order business logic: quoting, placing, status workflow, stock and payments."""
import secrets
from datetime import timedelta
from decimal import Decimal

from flask import current_app

from ..extensions import db
from ..models import STATUS_TRANSITIONS, Order, OrderEvent, OrderItem, OrderPromotion, Product, utcnow
from .promotions import bundle_savings
from ..utils import ApiError, money

ZERO = Decimal("0.00")


# --------------------------------------------------------------------------- quoting
def shipping_fee_for(subtotal: Decimal) -> Decimal:
    config = current_app.config
    if subtotal <= 0:
        return ZERO
    threshold = config["FREE_SHIPPING_THRESHOLD"]
    if threshold and subtotal >= threshold:
        return ZERO
    return money(config["SHIPPING_FEE"])


def parse_lines(raw_items) -> dict[int, int]:
    """Validate the cart payload and merge duplicate products."""
    max_qty = current_app.config["MAX_LINE_QUANTITY"]
    if not isinstance(raw_items, list) or not raw_items:
        raise ApiError("Your cart is empty", 400)
    if len(raw_items) > 50:
        raise ApiError("Too many different items in one order", 400)
    lines: dict[int, int] = {}
    for entry in raw_items:
        try:
            product_id = int(entry["product_id"])
            quantity = int(entry.get("quantity", 1))
        except (TypeError, ValueError, KeyError, AttributeError):
            raise ApiError("Invalid cart item", 400)
        if quantity < 1 or quantity > max_qty:
            raise ApiError(f"Quantity must be between 1 and {max_qty}", 400)
        lines[product_id] = lines.get(product_id, 0) + quantity
        if lines[product_id] > max_qty:
            raise ApiError(f"You can order at most {max_qty} of the same product", 400)
    return lines


def build_quote(raw_items) -> dict:
    """Current prices/stock for a cart (no locking, never fails on unavailable items)."""
    lines = parse_lines(raw_items)
    products = {p.id: p for p in Product.query.filter(Product.id.in_(lines)).all()}
    items, subtotal = [], ZERO
    for product_id, quantity in lines.items():
        product = products.get(product_id)
        if product is None or not product.is_active:
            items.append({"product_id": product_id, "available": False, "quantity": quantity})
            continue
        usable = min(quantity, product.stock)
        subtotal += product.price * usable
        items.append({
            "product_id": product.id, "available": product.stock > 0, "name": product.name,
            "price": float(product.price), "image": product.image, "stock": product.stock,
            "category": product.category.name if product.category else None,
            "requested": quantity, "quantity": usable,
        })
    subtotal = money(subtotal)
    savings = bundle_savings(products, {product_id: min(quantity, product.stock)
                                        for product_id, quantity in lines.items()
                                        if (product := products.get(product_id)) is not None})
    bundle_discount = money(sum((bundle["total_saving"] for bundle in savings), ZERO))
    after_discount = max(ZERO, subtotal - bundle_discount)
    fee = shipping_fee_for(after_discount)
    threshold = current_app.config["FREE_SHIPPING_THRESHOLD"]
    return {
        "items": items, "subtotal": float(subtotal), "bundle_discount": float(bundle_discount),
        "bundles": [{**bundle, "saving": float(bundle["saving"]), "total_saving": float(bundle["total_saving"])}
                    for bundle in savings],
        "shipping_fee": float(fee), "total": float(after_discount + fee),
        "free_shipping_remaining": float(max(ZERO, money(threshold) - after_discount)) if fee > 0 and threshold else 0,
    }


# --------------------------------------------------------------------------- stock
def _locked_products(ids):
    query = Product.query.options(db.lazyload(Product.category)).filter(Product.id.in_(list(ids)))
    return query.order_by(Product.id).with_for_update().all()


def release_stock(order: Order) -> None:
    if order.stock_released:
        return
    ids = [item.product_id for item in order.items if item.product_id]
    products = {p.id: p for p in _locked_products(ids)} if ids else {}
    for item in order.items:
        product = products.get(item.product_id)
        if product:
            product.stock += item.quantity
    order.stock_released = True


def reserve_stock_again(order: Order) -> bool:
    """Re-reserve stock for an order whose stock was released. False if not possible."""
    ids = [item.product_id for item in order.items if item.product_id]
    products = {p.id: p for p in _locked_products(ids)}
    for item in order.items:
        product = products.get(item.product_id)
        if product is None or not product.is_active or product.stock < item.quantity:
            return False
    for item in order.items:
        products[item.product_id].stock -= item.quantity
    order.stock_released = False
    return True


# --------------------------------------------------------------------------- placing
def new_tx_ref(order: Order) -> str:
    return f"ESO{order.id}-{secrets.token_hex(6)}"


def add_event(order: Order, status: str, note: str | None = None, actor_id: int | None = None) -> None:
    order.events.append(OrderEvent(status=status, note=note, actor_id=actor_id))


def place_order(user, raw_items, shipping: dict, payment_method: str, notes: str | None = None) -> Order:
    expire_stale_orders()
    lines = parse_lines(raw_items)
    products = {p.id: p for p in _locked_products(lines)}

    problems = []
    for product_id, quantity in lines.items():
        product = products.get(product_id)
        if product is None or not product.is_active:
            problems.append({"product_id": product_id, "reason": "unavailable", "available": 0,
                             "name": product.name if product else None})
        elif product.stock < quantity:
            problems.append({"product_id": product_id, "reason": "insufficient_stock",
                             "available": product.stock, "name": product.name})
    if problems:
        first = problems[0]
        if first["reason"] == "insufficient_stock":
            left = first["available"]
            message = (f"“{first['name']}” is out of stock" if left == 0
                       else f"Only {left} of “{first['name']}” left in stock")
        else:
            message = "Some items in your cart are no longer available"
        raise ApiError(message, 409, problems)

    savings = bundle_savings(products, lines)
    bundle_discount = money(sum((bundle["total_saving"] for bundle in savings), ZERO))
    order = Order(
        user_id=user.id, payment_method=payment_method, payment_status="unpaid", status="pending",
        shipping_name=shipping["name"], shipping_email=shipping["email"], shipping_phone=shipping["phone"],
        shipping_address=shipping["address"], shipping_city=shipping["city"], notes=notes,
    )
    subtotal = ZERO
    for product_id in sorted(lines):
        product, quantity = products[product_id], lines[product_id]
        product.stock -= quantity
        order.items.append(OrderItem(
            product_id=product.id, product_name=product.name, product_image=product.image,
            unit_price=product.price, quantity=quantity,
        ))
        subtotal += product.price * quantity
    order.subtotal = money(subtotal)
    after_discount = max(ZERO, order.subtotal - bundle_discount)
    order.shipping_fee = shipping_fee_for(after_discount)
    order.total = after_discount + order.shipping_fee
    for bundle in savings:
        order.promotions.append(OrderPromotion(
            bundle_id=bundle["id"], bundle_name=bundle["name"], quantity=bundle["quantity"],
            saving=bundle["saving"],
        ))

    db.session.add(order)
    db.session.flush()
    order.order_number = f"ES-{utcnow():%y%m%d}-{order.id:05d}"
    if payment_method == "chapa":
        order.tx_ref = new_tx_ref(order)
    add_event(order, "pending", "Order placed", user.id)
    db.session.commit()
    return order


# --------------------------------------------------------------------------- workflow
def _apply_status(order: Order, new_status: str, note: str | None, actor_id: int | None) -> None:
    order.status = new_status
    if new_status == "cancelled":
        release_stock(order)
    add_event(order, new_status, note, actor_id)


def set_status(order: Order, new_status: str, actor=None, note: str | None = None) -> Order:
    if new_status not in STATUS_TRANSITIONS:
        raise ApiError("Invalid order status", 422)
    if new_status == order.status:
        raise ApiError(f"Order is already {new_status}", 409)
    if new_status not in STATUS_TRANSITIONS[order.status]:
        raise ApiError(f"A {order.status} order cannot be changed to {new_status}", 409)
    actor_id = actor.id if actor else None
    _apply_status(order, new_status, note, actor_id)
    if new_status == "delivered" and order.payment_method == "cod" and order.payment_status == "unpaid":
        order.payment_status = "paid"
        order.paid_at = utcnow()
        add_event(order, "delivered", "Cash collected on delivery", actor_id)
    db.session.commit()
    return order


def cancel_by_customer(order: Order, user) -> Order:
    if order.status != "pending":
        raise ApiError("Only pending orders can be cancelled online. Please contact support.", 409)
    if order.payment_status == "paid":
        raise ApiError("This order is already paid. Please contact support to cancel and arrange a refund.", 409)
    return set_status(order, "cancelled", user, "Cancelled by customer")


def mark_paid(order: Order, reference: str | None = None, actor=None, note: str = "Payment received") -> Order:
    """Record a successful payment. Idempotent."""
    if order.payment_status == "paid":
        return order
    # Atomic claim: the return page, Chapa's callback and its webhook can all arrive at the same moment.
    # Only the request whose UPDATE actually changes the row records the payment.
    claimed = db.session.execute(
        db.update(Order).where(Order.id == order.id, Order.payment_status == "unpaid")
        .values(payment_status="paid", paid_at=utcnow())
    ).rowcount
    db.session.refresh(order)
    if not claimed:
        return order
    actor_id = actor.id if actor else None
    if reference:
        order.payment_reference = reference[:120]
    if order.status == "cancelled":
        if reserve_stock_again(order):
            order.status = "approved"
            add_event(order, "approved", f"{note} after cancellation - order reinstated", actor_id)
        else:
            add_event(order, "cancelled", f"{note} after the order was cancelled - refund required", actor_id)
    elif order.status == "pending":
        order.status = "approved"
        add_event(order, "approved", f"{note} - order approved", actor_id)
    else:
        add_event(order, order.status, note, actor_id)
    db.session.commit()
    return order


def set_payment_status(order: Order, payment_status: str, actor) -> Order:
    if payment_status == "paid" and order.payment_status == "unpaid":
        return mark_paid(order, actor=actor, note="Payment confirmed by admin")
    if payment_status == "refunded" and order.payment_status == "paid":
        order.payment_status = "refunded"
        add_event(order, order.status, "Payment refunded", actor.id)
        db.session.commit()
        return order
    raise ApiError(f"Payment cannot be changed from {order.payment_status} to {payment_status}", 409)


def expire_stale_orders() -> int:
    """Cancel online-payment orders that were never paid, releasing their stock."""
    minutes = current_app.config["UNPAID_ORDER_EXPIRY_MINUTES"]
    if minutes <= 0:
        return 0
    cutoff = utcnow() - timedelta(minutes=minutes)
    stale = Order.query.filter(
        Order.payment_method == "chapa", Order.payment_status == "unpaid",
        Order.status == "pending", Order.created_at < cutoff,
    ).all()
    for order in stale:
        _apply_status(order, "cancelled", "Payment was not completed in time", None)
    if stale:
        db.session.commit()
    return len(stale)
