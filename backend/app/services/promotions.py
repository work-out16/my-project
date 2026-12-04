"""Curated product bundles and their server-calculated savings."""
from decimal import Decimal

from ..models import Product
from ..utils import money

BUNDLES = (
    {
        "id": "desk-kit",
        "name": "Desk kit",
        "description": "Mechanical keyboard and wireless mouse for a ready-to-work setup.",
        "product_names": ("Mechanical Keyboard", "Wireless Mouse"),
        "saving": Decimal("400.00"),
    },
    {
        "id": "listen",
        "name": "Listen bundle",
        "description": "Wireless headphones and a Bluetooth speaker for music at home or on the go.",
        "product_names": ("Wireless Headphones", "Bluetooth Speaker"),
        "saving": Decimal("650.00"),
    },
    {
        "id": "phone-kit",
        "name": "Phone travel kit",
        "description": "A 65W USB-C charger and a 20,000 mAh power bank for charging anywhere.",
        "product_names": ("USB-C Fast Charger 65W", "Portable Power Bank 20,000 mAh"),
        "saving": Decimal("250.00"),
    },
)


def bundle_savings(products_by_id, quantities):
    """Return matching bundles, applying savings only to complete sets in the cart."""
    products_by_name = {}
    names = {name for bundle in BUNDLES for name in bundle["product_names"]}
    for product in Product.query.filter(Product.is_active.is_(True), Product.name.in_(names)).all():
        products_by_name.setdefault(product.name, []).append(product)
    matches = []
    for bundle in BUNDLES:
        matches_by_name = [products_by_name.get(name, []) for name in bundle["product_names"]]
        if any(len(matches) != 1 for matches in matches_by_name):
            continue
        products = [matches[0] for matches in matches_by_name]
        if any(product.id not in products_by_id for product in products):
            continue
        quantity = min(quantities.get(product.id, 0) for product in products)
        if quantity:
            saving = min(bundle["saving"], sum((product.price for product in products), Decimal("0.00")))
            matches.append({
                "id": bundle["id"],
                "name": bundle["name"],
                "quantity": quantity,
                "saving": money(saving),
                "total_saving": money(saving * quantity),
            })
    return matches
