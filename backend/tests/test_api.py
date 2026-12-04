"""API test-suite.  Run from the backend folder:  python -m unittest discover -s tests -v"""
import hashlib
import hmac
import io
import json
import tempfile
import unittest
from datetime import timedelta
from decimal import Decimal
from unittest import mock

from app import create_app
from app.extensions import db
from app.models import Category, Order, Product, SeedMarker, User, utcnow
from app.seed import DEMO_PASSWORD, ensure_product_galleries, seed_catalog
from app.services import chapa
from app.services import orders as order_service
from app.utils import reset_rate_limits

SHIPPING = {"name": "Abebe Kebede", "email": "abebe@example.com", "phone": "0911223344",
            "address": "Bole Road 12", "city": "Addis Ababa"}
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


class BaseCase(unittest.TestCase):
    config = {}

    def setUp(self):
        reset_rate_limits()
        self.upload_dir = tempfile.TemporaryDirectory(prefix="etechstar-test-uploads-")
        self.app = create_app({
            "SQLALCHEMY_DATABASE_URI": "sqlite:///:memory:", "SQLALCHEMY_ENGINE_OPTIONS": {},
            "PASSWORD_HASH_METHOD": "pbkdf2:sha256:1000", "SEED_DEMO_DATA": False,
            "UPLOAD_FOLDER": self.upload_dir.name, "FRONTEND_DIST": "/nonexistent",
            "TESTING": True,
            # Hermetic: never depend on (or use) a developer's real backend/.env - especially payment keys.
            "CHAPA_SECRET_KEY": "", "CHAPA_WEBHOOK_SECRET": "", "CHAPA_FALLBACK_EMAIL": "", "PUBLIC_API_URL": "",
            "CURRENCY": "ETB", "SHIPPING_FEE": Decimal("150"), "FREE_SHIPPING_THRESHOLD": Decimal("5000"),
            "LOW_STOCK_THRESHOLD": 5, "UNPAID_ORDER_EXPIRY_MINUTES": 60,
            "ADMIN_EMAIL": "admin@etechstar.com", "ADMIN_PASSWORD": "admin123",
            "FRONTEND_URL": "http://localhost:5173", "CORS_ORIGINS": ["http://localhost:5173"],
            **self.config,
        })
        self.ctx = self.app.app_context()
        self.ctx.push()
        self.client = self.app.test_client()

    def tearDown(self):
        db.session.remove()
        db.drop_all()
        self.ctx.pop()
        self.upload_dir.cleanup()

    # helpers
    def register(self, email="user@example.com", password="Passw0rd!", name="Test User"):
        r = self.client.post("/api/auth/register", json={"name": name, "email": email, "password": password})
        self.assertEqual(r.status_code, 201, r.json)
        return {"Authorization": f"Bearer {r.json['token']}"}

    def login(self, email, password):
        r = self.client.post("/api/auth/login", json={"email": email, "password": password})
        self.assertEqual(r.status_code, 200, r.json)
        return {"Authorization": f"Bearer {r.json['token']}"}

    def admin(self):
        return self.login("admin@etechstar.com", "admin123")

    def product(self, name):
        return Product.query.filter_by(name=name).one()

    def place(self, headers, items, method="cod", **extra):
        body = {"items": items, "shipping": SHIPPING, "payment_method": method, **extra}
        return self.client.post("/api/orders", json=body, headers=headers)


class AuthTests(BaseCase):
    def test_register_login_me(self):
        headers = self.register()
        r = self.client.get("/api/auth/me", headers=headers)
        self.assertEqual(r.json["user"]["email"], "user@example.com")
        self.assertEqual(r.json["user"]["role"], "customer")
        self.assertNotIn("password_hash", r.json["user"])
        self.login("USER@example.com", "Passw0rd!")  # email is case-insensitive

    def test_register_validation(self):
        r = self.client.post("/api/auth/register", json={"name": "A", "email": "nope", "password": "short"})
        self.assertEqual(r.status_code, 422)
        self.assertEqual(set(r.json["details"]), {"name", "email", "password"})
        r = self.client.post("/api/auth/register", json={"name": "Abel T", "email": "a@b.co", "password": "onlyletters"})
        self.assertIn("password", r.json["details"])

    def test_duplicate_email(self):
        self.register()
        r = self.client.post("/api/auth/register", json={"name": "Other", "email": "USER@example.com", "password": "Passw0rd!"})
        self.assertEqual(r.status_code, 409)

    def test_wrong_password_and_unknown_user_same_message(self):
        self.register()
        a = self.client.post("/api/auth/login", json={"email": "user@example.com", "password": "bad"})
        b = self.client.post("/api/auth/login", json={"email": "ghost@example.com", "password": "bad"})
        self.assertEqual((a.status_code, b.status_code), (401, 401))
        self.assertEqual(a.json, b.json)

    def test_protected_routes_need_token(self):
        self.assertEqual(self.client.get("/api/auth/me").status_code, 401)
        self.assertEqual(self.client.get("/api/orders", headers={"Authorization": "Bearer junk"}).status_code, 401)

    def test_profile_and_password_change(self):
        headers = self.register()
        r = self.client.put("/api/auth/me", json={"name": "New Name", "phone": "+251 911 223344"}, headers=headers)
        self.assertEqual(r.json["user"]["name"], "New Name")
        r = self.client.put("/api/auth/password", json={"current_password": "wrong", "new_password": "Newpass123"}, headers=headers)
        self.assertEqual(r.status_code, 422)
        r = self.client.put("/api/auth/password", json={"current_password": "Passw0rd!", "new_password": "Newpass123"}, headers=headers)
        self.assertEqual(r.status_code, 200)
        self.login("user@example.com", "Newpass123")

    def test_disabled_user_cannot_use_existing_token(self):
        headers = self.register()
        User.query.filter_by(email="user@example.com").one().is_active = False
        db.session.commit()
        self.assertEqual(self.client.get("/api/auth/me", headers=headers).status_code, 401)
        r = self.client.post("/api/auth/login", json={"email": "user@example.com", "password": "Passw0rd!"})
        self.assertEqual(r.status_code, 403)

    def test_login_rate_limit(self):
        codes = [self.client.post("/api/auth/login", json={"email": "x@y.zz", "password": "a"}).status_code
                 for _ in range(12)]
        self.assertEqual(codes[:10], [401] * 10)
        self.assertIn(429, codes[10:])


class CatalogTests(BaseCase):
    def test_list_pagination_and_sort(self):
        r = self.client.get("/api/products?per_page=5&sort=price_asc")
        self.assertEqual((r.json["total"], r.json["pages"], len(r.json["items"])), (16, 4, 5))
        prices = [p["price"] for p in r.json["items"]]
        self.assertEqual(prices, sorted(prices))

    def test_search_and_filters(self):
        names = lambda q: [p["name"] for p in self.client.get("/api/products?" + q).json["items"]]
        self.assertEqual(names("q=chronograph"), ["Classic Leather Chronograph"])
        self.assertEqual(names("q=100%25"), [])  # LIKE wildcards are escaped
        self.assertEqual(len(names("category=watches")), 2)
        self.assertEqual(len(names("min_price=100000")), 1)
        self.assertNotIn("LED Desk Lamp", names("in_stock=1&per_page=48"))
        self.assertTrue(all(n for n in names("on_sale=1")))

    def test_hidden_products_not_public(self):
        p = self.product("Wireless Mouse")
        p.is_active = False
        db.session.commit()
        self.assertEqual(self.client.get(f"/api/products/{p.id}").status_code, 404)
        self.assertNotIn(p.id, [x["id"] for x in self.client.get("/api/products?per_page=48").json["items"]])

    def test_detail_related_categories(self):
        p = self.product("Smartphone X1")
        r = self.client.get(f"/api/products/{p.id}")
        self.assertEqual(r.json["product"]["category"], "Electronics")
        self.assertEqual(len(self.client.get(f"/api/products/{p.id}/related").json["products"]), 4)
        cats = self.client.get("/api/categories").json["categories"]
        self.assertEqual(sum(c["product_count"] for c in cats), 16)
        self.assertTrue(all(isinstance(c["images"], list) and len(c["images"]) <= 3 for c in cats))
        electronics = next(c for c in cats if c["name"] == "Electronics")
        self.assertGreaterEqual(len(electronics["images"]), 2)

    def test_expanded_catalog_seed_is_idempotent_and_has_category_images(self):
        SeedMarker.query.filter_by(key="starter_galleries_v1").delete()
        db.session.commit()
        self.assertTrue(seed_catalog(include_expanded=True))
        ensure_product_galleries()
        self.assertFalse(seed_catalog(include_expanded=True))
        self.assertEqual(Product.query.count(), 56)
        self.assertEqual(Category.query.count(), 14)
        payload = self.client.get("/api/categories").json["categories"]
        self.assertTrue(all(isinstance(category["images"], list) for category in payload))
        self.assertTrue(all(category["images"] for category in payload if category["product_count"] > 0))

    def test_cart_validate(self):
        p = self.product("Wireless Mouse")
        r = self.client.post("/api/cart/validate", json={"items": [{"product_id": p.id, "quantity": 2}, {"product_id": 9999, "quantity": 1}]})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json["subtotal"], 2400.0)
        self.assertEqual(r.json["shipping_fee"], 150.0)
        self.assertFalse(r.json["items"][1]["available"])

    def test_bundle_quote_and_order_save_savings(self):
        keyboard, mouse = self.product("Mechanical Keyboard"), self.product("Wireless Mouse")
        cart = [{"product_id": keyboard.id, "quantity": 2}, {"product_id": mouse.id, "quantity": 1}]
        quote = self.client.post("/api/cart/validate", json={"items": cart}).json
        self.assertEqual(quote["subtotal"], 9600.0)
        self.assertEqual(quote["bundle_discount"], 400.0)
        self.assertEqual(quote["bundles"][0]["quantity"], 1)
        self.assertEqual(quote["total"], 9200.0)

        repeated = self.client.post("/api/cart/validate", json={"items": [
            {"product_id": keyboard.id, "quantity": 2}, {"product_id": mouse.id, "quantity": 2},
        ]}).json
        self.assertEqual(repeated["bundle_discount"], 800.0)
        self.assertEqual(repeated["bundles"][0]["quantity"], 2)

        headers = self.register()
        response = self.place(headers, cart)
        self.assertEqual(response.status_code, 201, response.json)
        order = response.json["order"]
        self.assertEqual((order["subtotal"], order["bundle_discount"], order["total"]), (9600.0, 400.0, 9200.0))
        self.assertEqual(order["bundles"][0]["name"], "Desk kit")
        self.assertEqual(order["bundles"][0]["quantity"], 1)

    def test_bundle_listing_and_incomplete_cart(self):
        bundles = self.client.get("/api/bundles").json["bundles"]
        self.assertEqual({bundle["id"] for bundle in bundles}, {"desk-kit", "listen", "phone-kit"})
        keyboard = self.product("Mechanical Keyboard")
        quote = self.client.post("/api/cart/validate", json={
            "items": [{"product_id": keyboard.id, "quantity": 1}],
        }).json
        self.assertEqual(quote["bundle_discount"], 0.0)
        self.assertEqual(quote["bundles"], [])
        mouse = self.product("Wireless Mouse")
        mouse.stock = 0
        db.session.commit()
        unavailable = self.client.post("/api/cart/validate", json={"items": [
            {"product_id": keyboard.id, "quantity": 1}, {"product_id": mouse.id, "quantity": 1},
        ]}).json
        self.assertEqual(unavailable["bundle_discount"], 0.0)
        self.assertFalse(next(bundle for bundle in self.client.get("/api/bundles").json["bundles"]
                              if bundle["id"] == "desk-kit")["available"])


class OrderTests(BaseCase):
    def test_place_order_totals_stock_and_number(self):
        headers = self.register()
        mouse = self.product("Wireless Mouse")
        start = mouse.stock
        r = self.place(headers, [{"product_id": mouse.id, "quantity": 2}])
        self.assertEqual(r.status_code, 201, r.json)
        order = r.json["order"]
        self.assertEqual((order["subtotal"], order["shipping_fee"], order["total"]), (2400.0, 150.0, 2550.0))
        self.assertTrue(order["order_number"].startswith("ES-"))
        self.assertEqual(order["status"], "pending")
        self.assertEqual(order["events"][0]["note"], "Order placed")
        self.assertEqual(db.session.get(Product, mouse.id).stock, start - 2)

    def test_free_shipping_over_threshold(self):
        headers = self.register()
        r = self.place(headers, [{"product_id": self.product("Smartphone X1").id, "quantity": 1}])
        self.assertEqual(r.json["order"]["shipping_fee"], 0.0)

    def test_price_comes_from_server_not_client(self):
        headers = self.register()
        mouse = self.product("Wireless Mouse")
        r = self.place(headers, [{"product_id": mouse.id, "quantity": 1, "price": 1}])
        self.assertEqual(r.json["order"]["items"][0]["unit_price"], 1200.0)

    def test_out_of_stock_is_atomic(self):
        headers = self.register()
        mouse, lamp = self.product("Wireless Mouse"), self.product("LED Desk Lamp")
        before = mouse.stock
        r = self.place(headers, [{"product_id": mouse.id, "quantity": 1}, {"product_id": lamp.id, "quantity": 1}])
        self.assertEqual(r.status_code, 409)
        self.assertEqual(Order.query.count(), 0)
        self.assertEqual(db.session.get(Product, mouse.id).stock, before)

    def test_quantity_and_validation(self):
        headers = self.register()
        mouse = self.product("Wireless Mouse")
        self.assertEqual(self.place(headers, [{"product_id": mouse.id, "quantity": 0}]).status_code, 400)
        self.assertEqual(self.place(headers, [{"product_id": mouse.id, "quantity": 99}]).status_code, 400)
        self.assertEqual(self.place(headers, []).status_code, 400)
        r = self.client.post("/api/orders", headers=headers, json={"items": [{"product_id": mouse.id, "quantity": 1}],
                                                                   "shipping": {"name": "A"}, "payment_method": "cod"})
        self.assertEqual(r.status_code, 422)
        self.assertIn("shipping.email", r.json["details"])
        self.assertEqual(Order.query.count(), 0)

    def test_chapa_not_offered_when_unconfigured(self):
        headers = self.register()
        r = self.place(headers, [{"product_id": self.product("Wireless Mouse").id, "quantity": 1}], method="chapa")
        self.assertEqual(r.status_code, 422)
        cfg = self.client.get("/api/config").json
        self.assertFalse(next(m for m in cfg["payment_methods"] if m["id"] == "chapa")["enabled"])

    def test_order_privacy(self):
        a, b = self.register("a@example.com"), self.register("b@example.com")
        oid = self.place(a, [{"product_id": self.product("Wireless Mouse").id, "quantity": 1}]).json["order"]["id"]
        self.assertEqual(self.client.get(f"/api/orders/{oid}", headers=b).status_code, 404)
        self.assertEqual(self.client.get(f"/api/orders/{oid}", headers=a).status_code, 200)
        self.assertEqual(self.client.get(f"/api/orders/{oid}", headers=self.admin()).status_code, 200)
        self.assertEqual(self.client.get("/api/orders", headers=b).json["total"], 0)
        self.assertEqual(self.client.post(f"/api/orders/{oid}/cancel", headers=b).status_code, 404)

    def test_customer_cancel_restores_stock(self):
        headers = self.register()
        mouse = self.product("Wireless Mouse")
        start = mouse.stock
        oid = self.place(headers, [{"product_id": mouse.id, "quantity": 3}]).json["order"]["id"]
        r = self.client.post(f"/api/orders/{oid}/cancel", headers=headers)
        self.assertEqual(r.json["order"]["status"], "cancelled")
        self.assertEqual(db.session.get(Product, mouse.id).stock, start)
        self.assertEqual(self.client.post(f"/api/orders/{oid}/cancel", headers=headers).status_code, 409)

    def test_customer_cannot_cancel_after_approval(self):
        headers = self.register()
        oid = self.place(headers, [{"product_id": self.product("Wireless Mouse").id, "quantity": 1}]).json["order"]["id"]
        self.client.put(f"/api/admin/orders/{oid}/status", json={"status": "approved"}, headers=self.admin())
        self.assertEqual(self.client.post(f"/api/orders/{oid}/cancel", headers=headers).status_code, 409)


class AdminOrderTests(BaseCase):
    def setUp(self):
        super().setUp()
        self.user = self.register()
        self.mouse = self.product("Wireless Mouse")
        self.oid = self.place(self.user, [{"product_id": self.mouse.id, "quantity": 1}]).json["order"]["id"]
        self.adm = self.admin()

    def status(self, status, **extra):
        return self.client.put(f"/api/admin/orders/{self.oid}/status", json={"status": status, **extra}, headers=self.adm)

    def test_full_workflow_and_cod_paid_on_delivery(self):
        for status in ("approved", "processing", "shipped", "delivered"):
            self.assertEqual(self.status(status).status_code, 200, status)
        order = self.client.get(f"/api/orders/{self.oid}", headers=self.user).json["order"]
        self.assertEqual((order["status"], order["payment_status"]), ("delivered", "paid"))
        self.assertEqual([e["status"] for e in order["events"]][:5], ["pending", "approved", "processing", "shipped", "delivered"])

    def test_invalid_transitions(self):
        self.assertEqual(self.status("shipped").status_code, 409)
        self.assertEqual(self.status("pending").status_code, 409)
        self.assertEqual(self.status("bogus").status_code, 422)
        self.status("cancelled")
        self.assertEqual(self.status("approved").status_code, 409)

    def test_admin_cancel_restores_stock_once(self):
        stock = db.session.get(Product, self.mouse.id).stock
        self.status("cancelled", note="Customer called")
        self.assertEqual(db.session.get(Product, self.mouse.id).stock, stock + 1)
        self.status("cancelled")  # rejected, no double restock
        self.assertEqual(db.session.get(Product, self.mouse.id).stock, stock + 1)

    def test_payment_status_changes(self):
        r = self.client.put(f"/api/admin/orders/{self.oid}/payment", json={"payment_status": "paid"}, headers=self.adm)
        self.assertEqual((r.json["order"]["payment_status"], r.json["order"]["status"]), ("paid", "approved"))
        r = self.client.put(f"/api/admin/orders/{self.oid}/payment", json={"payment_status": "refunded"}, headers=self.adm)
        self.assertEqual(r.json["order"]["payment_status"], "refunded")
        r = self.client.put(f"/api/admin/orders/{self.oid}/payment", json={"payment_status": "paid"}, headers=self.adm)
        self.assertEqual(r.status_code, 409)

    def test_customers_cannot_use_admin_api(self):
        for method, url in [("get", "/api/admin/stats"), ("get", "/api/admin/orders"), ("get", "/api/admin/users"),
                            ("post", "/api/admin/products"), ("put", f"/api/admin/orders/{self.oid}/status")]:
            self.assertEqual(getattr(self.client, method)(url, json={}, headers=self.user).status_code, 403, url)
            self.assertEqual(getattr(self.client, method)(url, json={}).status_code, 401, url)

    def test_order_list_filters_and_csv_export(self):
        r = self.client.get("/api/admin/orders?status=pending&q=abebe", headers=self.adm)
        self.assertEqual(r.json["total"], 1)
        self.assertEqual(self.client.get("/api/admin/orders?status=shipped", headers=self.adm).json["total"], 0)
        csv_response = self.client.get("/api/admin/orders/export.csv", headers=self.adm)
        self.assertEqual(csv_response.mimetype, "text/csv")
        self.assertIn("Wireless Mouse x1", csv_response.get_data(as_text=True))
        self.assertIn("Bundle discount", csv_response.get_data(as_text=True).splitlines()[0])

    def test_csv_formula_injection_guard(self):
        Order.query.get(self.oid).shipping_name = "=HYPERLINK(\"http://evil\")"
        db.session.commit()
        text = self.client.get("/api/admin/orders/export.csv", headers=self.adm).get_data(as_text=True)
        self.assertIn("'=HYPERLINK", text)


class ChapaTests(BaseCase):
    config = {"CHAPA_SECRET_KEY": "CHASECK_TEST-abc", "CHAPA_WEBHOOK_SECRET": "whsec",
              "CORS_ORIGINS": ["http://localhost:5173", "http://localhost:5000"]}

    def setUp(self):
        super().setUp()
        self.calls = []
        self.verify_result = {"status": "success", "amount": None, "currency": "ETB", "reference": "AP123"}
        patcher = mock.patch.object(chapa, "_call", side_effect=self.fake_call)
        patcher.start()
        self.addCleanup(patcher.stop)
        self.user = self.register()
        self.mouse = self.product("Wireless Mouse")

    def fake_call(self, method, path, payload=None):
        self.calls.append((method, path, payload))
        if path.endswith("/initialize"):
            return {"status": "success", "data": {"checkout_url": "https://checkout.chapa.co/pay/xyz"}}
        data = dict(self.verify_result)
        if data["amount"] is None:
            data["amount"] = str(Order.query.order_by(Order.id.desc()).first().total)
        return {"status": "success", "data": data}

    def order(self):
        r = self.place(self.user, [{"product_id": self.mouse.id, "quantity": 1}], method="chapa")
        self.assertEqual(r.status_code, 201, r.json)
        return r.json

    def test_initialize_and_pay(self):
        body = self.order()
        self.assertEqual(body["payment"]["checkout_url"], "https://checkout.chapa.co/pay/xyz")
        _, path, payload = self.calls[0]
        self.assertEqual((payload["amount"], payload["currency"]), ("1350.00", "ETB"))
        self.assertEqual(payload["phone_number"], "0911223344")
        self.assertIn("/payment/return?tx_ref=ESO", payload["return_url"])
        tx_ref = payload["tx_ref"]

        r = self.client.post("/api/payments/chapa/verify", json={"tx_ref": tx_ref}, headers=self.user)
        self.assertEqual((r.status_code, r.json["paid"]), (200, True), r.json)
        self.assertEqual((r.json["order"]["payment_status"], r.json["order"]["status"]), ("paid", "approved"))
        again = self.client.post("/api/payments/chapa/verify", json={"tx_ref": tx_ref}, headers=self.user)
        self.assertTrue(again.json["paid"])

    def test_wrong_amount_or_currency_is_rejected(self):
        tx_ref = self.order() and self.calls[0][2]["tx_ref"]
        self.verify_result["amount"] = "1.00"
        r = self.client.post("/api/payments/chapa/verify", json={"tx_ref": tx_ref}, headers=self.user)
        self.assertEqual(r.status_code, 409)
        self.assertEqual(Order.query.one().payment_status, "unpaid")
        self.verify_result.update(amount="1350.00", currency="USD")
        self.assertEqual(self.client.post("/api/payments/chapa/verify", json={"tx_ref": tx_ref}, headers=self.user).status_code, 409)

    def test_pending_and_failed_outcomes(self):
        tx_ref = self.order() and self.calls[0][2]["tx_ref"]
        self.verify_result["status"] = "pending"
        r = self.client.post("/api/payments/chapa/verify", json={"tx_ref": tx_ref}, headers=self.user)
        self.assertEqual((r.json["outcome"], r.json["paid"]), ("pending", False))
        self.verify_result["status"] = "failed"
        self.assertEqual(self.client.post("/api/payments/chapa/verify", json={"tx_ref": tx_ref}, headers=self.user).json["outcome"], "failed")

    def test_cannot_verify_other_customers_reference_or_garbage(self):
        tx_ref = self.order() and self.calls[0][2]["tx_ref"]
        other = self.register("other@example.com")
        self.assertEqual(self.client.post("/api/payments/chapa/verify", json={"tx_ref": tx_ref}, headers=other).status_code, 404)
        self.assertEqual(self.client.post("/api/payments/chapa/verify", json={"tx_ref": "../../x"}, headers=self.user).status_code, 404)

    def test_return_url_follows_the_address_the_customer_uses(self):
        items = [{"product_id": self.mouse.id, "quantity": 1}]
        self.place(self.user, items, method="chapa", return_origin="http://localhost:5000/")
        self.assertTrue(self.calls[-1][2]["return_url"].startswith("http://localhost:5000/payment/return?tx_ref=ESO"))
        self.place(self.user, items, method="chapa", return_origin="https://evil.example")   # unknown origin is ignored
        self.assertTrue(self.calls[-1][2]["return_url"].startswith("http://localhost:5173/payment/return"))
        self.place(self.user, items, method="chapa")                                         # none sent -> FRONTEND_URL
        self.assertTrue(self.calls[-1][2]["return_url"].startswith("http://localhost:5173/payment/return"))
        oid = Order.query.order_by(Order.id.desc()).first().id
        self.client.post(f"/api/orders/{oid}/pay", json={"return_origin": "http://localhost:5000"}, headers=self.user)
        self.assertTrue(self.calls[-1][2]["return_url"].startswith("http://localhost:5000/payment/return"))

    def test_email_rejected_by_chapa_is_retried_without_it(self):
        body = self.order()
        order = db.session.get(Order, body["order"]["id"])
        reject = chapa.ChapaError("Chapa did not accept the order details (email: validation.email).", 400, {"email": ["validation.email"]})
        ok = {"status": "success", "data": {"checkout_url": "https://checkout.chapa.co/pay/retry"}}
        with mock.patch.object(chapa, "_call", side_effect=[reject, ok]) as call:
            url = chapa.start_payment(order)
        self.assertEqual(url, "https://checkout.chapa.co/pay/retry")
        self.assertIn("email", call.call_args_list[0].args[2])
        self.assertNotIn("email", call.call_args_list[1].args[2])

    def test_fallback_email_used_when_chapa_requires_one(self):
        order = db.session.get(Order, self.order()["order"]["id"])
        self.app.config["CHAPA_FALLBACK_EMAIL"] = "payments@gmail.com"
        reject = chapa.ChapaError("email", 400, {"email": ["validation.email"]})
        ok = {"status": "success", "data": {"checkout_url": "https://checkout.chapa.co/pay/fb"}}
        with mock.patch.object(chapa, "_call", side_effect=[reject, reject, ok]) as call:
            self.assertEqual(chapa.start_payment(order), "https://checkout.chapa.co/pay/fb")
        self.assertEqual(call.call_args_list[2].args[2]["email"], "payments@gmail.com")

    def test_unfixable_email_error_is_explained_and_other_errors_are_not_retried(self):
        order = db.session.get(Order, self.order()["order"]["id"])
        reject = chapa.ChapaError("email", 400, {"email": ["validation.email"]})
        with mock.patch.object(chapa, "_call", side_effect=[reject, reject]):
            with self.assertRaises(chapa.ChapaError) as ctx:
                chapa.start_payment(order)
        self.assertIn("valid, reachable email", ctx.exception.message)
        other = chapa.ChapaError("Invalid API Key", 401)
        with mock.patch.object(chapa, "_call", side_effect=[other]) as call:
            with self.assertRaises(chapa.ChapaError):
                chapa.start_payment(order)
        self.assertEqual(call.call_count, 1)

    def test_pay_again_issues_new_reference(self):
        body = self.order()
        first = self.calls[0][2]["tx_ref"]
        r = self.client.post(f"/api/orders/{body['order']['id']}/pay", headers=self.user)
        self.assertEqual(r.status_code, 200)
        self.assertNotEqual(self.calls[-1][2]["tx_ref"], first)

    def test_webhook_signature(self):
        self.order()
        tx_ref = self.calls[0][2]["tx_ref"]
        raw = json.dumps({"tx_ref": tx_ref, "status": "success"}).encode()
        bad = self.client.post("/api/payments/chapa/webhook", data=raw, headers={"x-chapa-signature": "00"})
        self.assertEqual(bad.status_code, 401)
        sig = hmac.new(b"whsec", raw, hashlib.sha256).hexdigest()
        ok = self.client.post("/api/payments/chapa/webhook", data=raw, headers={"x-chapa-signature": sig})
        self.assertEqual((ok.status_code, ok.json["status"]), (200, "paid"))
        self.assertEqual(Order.query.one().payment_status, "paid")

    def test_payment_is_recorded_once_when_confirmed_by_several_paths(self):
        self.order()
        tx_ref = self.calls[0][2]["tx_ref"]
        self.client.post("/api/payments/chapa/verify", json={"tx_ref": tx_ref}, headers=self.user)
        self.client.get(f"/api/payments/chapa/callback?trx_ref={tx_ref}")
        raw = json.dumps({"tx_ref": tx_ref}).encode()
        sig = hmac.new(b"whsec", raw, hashlib.sha256).hexdigest()
        self.client.post("/api/payments/chapa/webhook", data=raw, headers={"x-chapa-signature": sig})
        order = Order.query.one()
        self.assertEqual(len([e for e in order.events if e.note and "Paid online" in e.note]), 1)
        events_before = len(order.events)
        order_service.mark_paid(order, "again")
        self.assertEqual(len(order.events), events_before)

    def test_refunded_order_cannot_flip_back_to_paid(self):
        body = self.order()
        order = db.session.get(Order, body["order"]["id"])
        order.payment_status = "refunded"
        db.session.commit()
        order_service.mark_paid(order, "late")
        self.assertEqual(db.session.get(Order, order.id).payment_status, "refunded")

    def test_check_payment_finds_a_payment_made_with_an_earlier_reference(self):
        body = self.order()
        oid = body["order"]["id"]
        first_ref = self.calls[0][2]["tx_ref"]
        self.client.post(f"/api/orders/{oid}/pay", json={}, headers=self.user)       # "Pay now" pressed again -> new reference
        second_ref = self.calls[-1][2]["tx_ref"]
        self.assertNotEqual(first_ref, second_ref)
        original = self.fake_call

        def only_first_ref_paid(method, path, payload=None):
            if method == "GET":
                if path.endswith(first_ref):
                    return original(method, path, payload)
                raise chapa.ChapaError("Transaction not found", 404)
            return original(method, path, payload)
        with mock.patch.object(chapa, "_call", side_effect=only_first_ref_paid):
            r = self.client.post(f"/api/orders/{oid}/check-payment", headers=self.user)
        self.assertEqual((r.status_code, r.json["paid"]), (200, True), r.json)
        self.assertEqual(r.json["order"]["payment_status"], "paid")
        again = self.client.post(f"/api/orders/{oid}/check-payment", headers=self.user)   # safe to repeat
        self.assertTrue(again.json["paid"])

    def test_check_payment_reports_pending_and_protects_other_customers(self):
        oid = self.order()["order"]["id"]
        with mock.patch.object(chapa, "_call", side_effect=chapa.ChapaError("Transaction not found", 404)):
            r = self.client.post(f"/api/orders/{oid}/check-payment", headers=self.user)
        self.assertEqual((r.json["outcome"], r.json["paid"]), ("pending", False))
        other = self.register("other@example.com")
        self.assertEqual(self.client.post(f"/api/orders/{oid}/check-payment", headers=other).status_code, 404)

    def test_callback_marks_paid(self):
        self.order()
        tx_ref = self.calls[0][2]["tx_ref"]
        r = self.client.get(f"/api/payments/chapa/callback?trx_ref={tx_ref}")
        self.assertEqual(r.json["status"], "paid")

    def test_chapa_start_failure_keeps_order_payable_later(self):
        with mock.patch.object(chapa, "_call", side_effect=chapa.ChapaError("Chapa is down", 502)):
            r = self.place(self.user, [{"product_id": self.mouse.id, "quantity": 1}], method="chapa")
        self.assertEqual(r.status_code, 201)
        self.assertIsNone(r.json["payment"]["checkout_url"])
        self.assertEqual(r.json["payment"]["error"], "Chapa is down")
        self.assertEqual(r.json["order"]["payment_status"], "unpaid")

    def test_unpaid_online_orders_expire_and_release_stock(self):
        start = self.mouse.stock
        body = self.order()
        self.assertEqual(db.session.get(Product, self.mouse.id).stock, start - 1)
        order = db.session.get(Order, body["order"]["id"])
        order.created_at = utcnow() - timedelta(minutes=120)
        db.session.commit()
        self.assertEqual(order_service.expire_stale_orders(), 1)
        db.session.refresh(order)
        self.assertEqual(order.status, "cancelled")
        self.assertEqual(db.session.get(Product, self.mouse.id).stock, start)

    def test_late_payment_reinstates_order_when_stock_allows(self):
        start = self.mouse.stock
        body = self.order()
        tx_ref = self.calls[0][2]["tx_ref"]
        order = db.session.get(Order, body["order"]["id"])
        order.created_at = utcnow() - timedelta(minutes=120)
        db.session.commit()
        order_service.expire_stale_orders()
        r = self.client.post("/api/payments/chapa/verify", json={"tx_ref": tx_ref}, headers=self.user)
        self.assertEqual(r.json["order"]["status"], "approved")
        self.assertEqual(db.session.get(Product, self.mouse.id).stock, start - 1)


class ChapaSetupTests(BaseCase):
    config = {"CHAPA_SECRET_KEY": "CHASECK_TEST-abc", "PUBLIC_API_URL": "https://shop.example.com"}

    def test_mode_and_status_endpoint(self):
        self.assertEqual(chapa.mode(), "test")
        status = self.client.get("/api/admin/payments/status", headers=self.admin()).json["chapa"]
        self.assertEqual((status["configured"], status["mode"]), (True, "test"))
        self.assertEqual(status["callback_url"], "https://shop.example.com/api/payments/chapa/callback")
        self.assertTrue(any("WEBHOOK_SECRET" in w for w in status["warnings"]))
        self.assertEqual(self.client.get("/api/admin/payments/status", headers=self.register()).status_code, 403)

    def test_credential_check_outcomes(self):
        with mock.patch.object(chapa, "_call", side_effect=chapa.ChapaError("Transaction not found", 404)):
            self.assertTrue(chapa.check_credentials()["ok"])
        with mock.patch.object(chapa, "_call", side_effect=chapa.ChapaError("Invalid API Key", 401)):
            result = self.client.post("/api/admin/payments/chapa/check", headers=self.admin()).json
            self.assertFalse(result["ok"])
        with mock.patch.object(chapa, "_call", side_effect=chapa.ChapaError("Could not reach Chapa", 502)):
            self.assertFalse(chapa.check_credentials()["ok"])

    def test_validation_errors_from_chapa_are_readable(self):
        import io
        from urllib.error import HTTPError
        body = b'{"message":{"email":["validation.email"]},"status":"failed","data":null}'
        err = HTTPError("https://api.chapa.co", 400, "Bad Request", {}, io.BytesIO(body))
        with mock.patch("app.services.chapa.urlrequest.urlopen", side_effect=err):
            with self.assertRaises(chapa.ChapaError) as ctx:
                chapa._call("POST", "/transaction/initialize", {})
        self.assertEqual(ctx.exception.fields, {"email": ["validation.email"]})
        self.assertIn("email: validation.email", ctx.exception.message)
        self.assertNotIn("{", ctx.exception.message)

    @staticmethod
    def _response(payload):
        import io
        class Response(io.BytesIO):
            def __enter__(self): return self
            def __exit__(self, *a): return False
        return Response(json.dumps(payload).encode())

    def test_reads_are_retried_on_flaky_connections(self):
        from urllib.error import URLError
        good = self._response({"status": "success", "data": {"status": "success"}})
        with mock.patch("app.services.chapa.time.sleep"), \
             mock.patch("app.services.chapa.urlrequest.urlopen", side_effect=[URLError("reset"), TimeoutError(), good]) as call:
            result = chapa._call("GET", "/transaction/verify/x")
        self.assertEqual(result["status"], "success")
        self.assertEqual(call.call_count, 3)

    def test_posts_are_never_repeated(self):
        from urllib.error import URLError
        with mock.patch("app.services.chapa.time.sleep"), \
             mock.patch("app.services.chapa.urlrequest.urlopen", side_effect=URLError("reset")) as call:
            with self.assertRaises(chapa.ChapaError):
                chapa._call("POST", "/transaction/initialize", {})
        self.assertEqual(call.call_count, 1)

    def test_network_failure_names_the_real_reason(self):
        import socket
        from urllib.error import URLError
        with mock.patch("app.services.chapa.time.sleep"), \
             mock.patch("app.services.chapa.urlrequest.urlopen", side_effect=URLError(socket.gaierror(11001, "getaddrinfo failed"))):
            with self.assertRaises(chapa.ChapaError) as ctx:
                chapa._call("GET", "/transaction/verify/x")
        self.assertIn("DNS", ctx.exception.message)

    def test_strict_certificate_failure_falls_back_to_normal_verification(self):
        import ssl
        from urllib.error import URLError
        cert_error = URLError(ssl.SSLCertVerificationError("CERTIFICATE_VERIFY_FAILED: Missing Authority Key Identifier"))
        good = self._response({"status": "success", "data": {}})
        with mock.patch("app.services.chapa.time.sleep"), \
             mock.patch("app.services.chapa.urlrequest.urlopen", side_effect=[cert_error, good]) as call:
            chapa._call("GET", "/transaction/verify/x")
        first, second = (c.kwargs["context"] for c in call.call_args_list)
        strict_flag = getattr(ssl, "VERIFY_X509_STRICT", 0)
        self.assertEqual(first.verify_flags, ssl.create_default_context().verify_flags)   # first try: Python's defaults
        self.assertFalse(second.verify_flags & strict_flag)                              # retry: strict X.509 flag off
        self.assertEqual(second.verify_mode, ssl.CERT_REQUIRED)  # still fully verified

    def test_blocked_network_is_not_reported_as_a_rejected_key(self):
        import io
        from urllib.error import HTTPError
        proxy_block = HTTPError("https://api.chapa.co", 403, "Forbidden", {}, io.BytesIO(b"Host not in allowlist"))
        with mock.patch("app.services.chapa.urlrequest.urlopen", side_effect=proxy_block):
            result = chapa.check_credentials()
        self.assertFalse(result["ok"])
        self.assertIn("Could not reach Chapa", result["message"])
        real_rejection = HTTPError("https://api.chapa.co", 401, "Unauthorized", {},
                                   io.BytesIO(b'{"message":"Invalid API Key or Token","status":"failed","data":null}'))
        with mock.patch("app.services.chapa.urlrequest.urlopen", side_effect=real_rejection):
            result = chapa.check_credentials()
        self.assertFalse(result["ok"])
        self.assertIn("rejected the secret key", result["message"])
        not_found = HTTPError("https://api.chapa.co", 400, "Bad Request", {},
                              io.BytesIO(b'{"message":"Transaction not found","status":"failed","data":null}'))
        with mock.patch("app.services.chapa.urlrequest.urlopen", side_effect=not_found):
            self.assertTrue(chapa.check_credentials()["ok"])

    def test_not_configured(self):
        self.app.config["CHAPA_SECRET_KEY"] = ""
        self.assertFalse(chapa.check_credentials()["ok"])
        self.assertIsNone(chapa.mode())
        self.assertIn("disabled", chapa.setup_warnings()[0])

    def test_live_key_over_http_is_flagged(self):
        self.app.config.update(CHAPA_SECRET_KEY="CHASECK-live123", FRONTEND_URL="http://shop.example.com")
        self.assertEqual(chapa.mode(), "live")
        self.assertTrue(any("HTTPS" in w for w in chapa.setup_warnings()))


class ReviewWishlistTests(BaseCase):
    def test_reviews_aggregate_and_verified_flag(self):
        headers = self.register()
        mouse = self.product("Wireless Mouse")
        self.assertEqual(self.client.post(f"/api/products/{mouse.id}/reviews", json={"rating": 9}, headers=headers).status_code, 422)
        r = self.client.post(f"/api/products/{mouse.id}/reviews", json={"rating": 4, "comment": "Nice"}, headers=headers)
        self.assertEqual(r.status_code, 201)
        self.assertFalse(r.json["review"]["verified_purchase"])
        self.place(headers, [{"product_id": mouse.id, "quantity": 1}])
        r = self.client.post(f"/api/products/{mouse.id}/reviews", json={"rating": 5, "title": "Better"}, headers=headers)
        self.assertEqual(r.status_code, 200)  # updated, not duplicated
        self.assertTrue(r.json["review"]["verified_purchase"])
        self.assertEqual((r.json["product"]["rating_avg"], r.json["product"]["rating_count"]), (5.0, 1))
        listing = self.client.get(f"/api/products/{mouse.id}/reviews", headers=headers).json
        self.assertEqual((listing["total"], listing["mine"]["rating"]), (1, 5))
        self.assertEqual(listing["items"][0]["author"], "Test U.")
        self.assertEqual(self.client.delete(f"/api/reviews/{listing['mine']['id']}", headers=headers).status_code, 200)
        self.assertEqual(self.client.get(f"/api/products/{mouse.id}").json["product"]["rating_count"], 0)

    def test_cannot_delete_someone_elses_review(self):
        a, b = self.register("a@example.com"), self.register("b@example.com")
        mouse = self.product("Wireless Mouse")
        rid = self.client.post(f"/api/products/{mouse.id}/reviews", json={"rating": 3}, headers=a).json["review"]["id"]
        self.assertEqual(self.client.delete(f"/api/reviews/{rid}", headers=b).status_code, 403)
        self.assertEqual(self.client.delete(f"/api/reviews/{rid}", headers=self.admin()).status_code, 200)

    def test_wishlist(self):
        headers = self.register()
        mouse = self.product("Wireless Mouse")
        self.assertEqual(self.client.post(f"/api/wishlist/{mouse.id}", headers=headers).status_code, 201)
        self.client.post(f"/api/wishlist/{mouse.id}", headers=headers)  # idempotent
        self.assertEqual(self.client.get("/api/wishlist", headers=headers).json["ids"], [mouse.id])
        self.client.delete(f"/api/wishlist/{mouse.id}", headers=headers)
        self.assertEqual(self.client.get("/api/wishlist", headers=headers).json["ids"], [])
        self.assertEqual(self.client.post("/api/wishlist/9999", headers=headers).status_code, 404)


class AdminCatalogTests(BaseCase):
    def setUp(self):
        super().setUp()
        self.adm = self.admin()
        self.cat = self.client.get("/api/categories").json["categories"][0]["id"]

    def payload(self, **extra):
        return {"name": "Test Product", "description": "A perfectly fine test product.", "price": "99.50",
                "category_id": self.cat, "stock": 7, **extra}

    def test_product_crud(self):
        r = self.client.post("/api/admin/products", json=self.payload(compare_at_price=120, is_featured=True), headers=self.adm)
        self.assertEqual(r.status_code, 201, r.json)
        pid = r.json["product"]["id"]
        self.assertEqual(r.json["product"]["discount_percent"], 17)
        r = self.client.put(f"/api/admin/products/{pid}", json={"stock": 3, "price": 80}, headers=self.adm)
        self.assertEqual((r.json["product"]["stock"], r.json["product"]["price"], r.json["product"]["name"]), (3, 80.0, "Test Product"))
        self.assertEqual(self.client.delete(f"/api/admin/products/{pid}", headers=self.adm).json["archived"], False)
        self.assertEqual(self.client.get(f"/api/admin/products/{pid}", headers=self.adm).status_code, 404)

    def test_product_validation(self):
        r = self.client.post("/api/admin/products", json={"name": "x", "price": -1}, headers=self.adm)
        self.assertEqual(r.status_code, 422)
        self.assertTrue({"name", "description", "price", "category_id", "stock"} <= set(r.json["details"]))
        r = self.client.post("/api/admin/products", json=self.payload(compare_at_price=50), headers=self.adm)
        self.assertIn("compare_at_price", r.json["details"])
        r = self.client.post("/api/admin/products", json=self.payload(image="javascript:alert(1)"), headers=self.adm)
        self.assertIn("image", r.json["details"])
        r = self.client.post("/api/admin/products", json=self.payload(stock=1.5), headers=self.adm)
        self.assertIn("stock", r.json["details"])

    def test_deleting_product_with_orders_archives_it(self):
        user = self.register()
        mouse = self.product("Wireless Mouse")
        self.place(user, [{"product_id": mouse.id, "quantity": 1}])
        r = self.client.delete(f"/api/admin/products/{mouse.id}", headers=self.adm)
        self.assertTrue(r.json["archived"])
        self.assertFalse(db.session.get(Product, mouse.id).is_active)
        self.assertEqual(self.client.get("/api/orders", headers=user).json["items"][0]["items"][0]["product_name"], "Wireless Mouse")

    def test_admin_list_includes_hidden_and_filters(self):
        p = self.product("Wireless Mouse")
        p.is_active = False
        db.session.commit()
        self.assertEqual(self.client.get("/api/admin/products?state=hidden", headers=self.adm).json["total"], 1)
        self.assertEqual(self.client.get("/api/admin/products?state=out", headers=self.adm).json["total"], 1)
        self.assertGreaterEqual(self.client.get("/api/admin/products?state=low", headers=self.adm).json["total"], 1)

    def test_category_crud(self):
        r = self.client.post("/api/admin/categories", json={"name": "Garden"}, headers=self.adm)
        cid = r.json["category"]["id"]
        self.assertEqual(r.json["category"]["slug"], "garden")
        self.assertEqual(self.client.post("/api/admin/categories", json={"name": "garden"}, headers=self.adm).status_code, 409)
        r = self.client.put(f"/api/admin/categories/{cid}", json={"name": "Garden & Outdoor"}, headers=self.adm)
        self.assertEqual(r.json["category"]["slug"], "garden-outdoor")
        self.assertEqual(self.client.delete(f"/api/admin/categories/{cid}", headers=self.adm).status_code, 200)
        self.assertEqual(self.client.delete(f"/api/admin/categories/{self.cat}", headers=self.adm).status_code, 409)

    def test_user_management(self):
        self.register("c@example.com")
        users = self.client.get("/api/admin/users?q=c@example", headers=self.adm).json
        uid = users["items"][0]["id"]
        r = self.client.put(f"/api/admin/users/{uid}", json={"is_active": False}, headers=self.adm)
        self.assertFalse(r.json["user"]["is_active"])
        admin_id = User.query.filter_by(role="admin").one().id
        self.assertEqual(self.client.put(f"/api/admin/users/{admin_id}", json={"role": "customer"}, headers=self.adm).status_code, 409)
        self.assertEqual(self.client.put(f"/api/admin/users/{uid}", json={"role": "boss"}, headers=self.adm).status_code, 422)

    def test_upload_accepts_real_images_only(self):
        ok = self.client.post("/api/admin/uploads", headers=self.adm, content_type="multipart/form-data",
                              data={"file": (io.BytesIO(PNG), "photo.png")})
        self.assertEqual(ok.status_code, 201, ok.json)
        self.assertTrue(ok.json["url"].startswith("/uploads/") and ok.json["url"].endswith(".png"))
        served = self.client.get(ok.json["url"])
        self.assertEqual((served.status_code, served.mimetype), (200, "image/png"))
        fake = self.client.post("/api/admin/uploads", headers=self.adm, content_type="multipart/form-data",
                                data={"file": (io.BytesIO(b"<script>alert(1)</script>"), "evil.png")})
        self.assertEqual(fake.status_code, 415)
        self.assertEqual(self.client.get("/uploads/../../etc/passwd").status_code, 404)

    def test_dashboard_stats_shape(self):
        user = self.register()
        self.place(user, [{"product_id": self.product("Wireless Mouse").id, "quantity": 2}])
        stats = self.client.get("/api/admin/stats", headers=self.adm).json
        self.assertEqual(stats["totals"]["orders"], 1)
        self.assertEqual(stats["totals"]["pending_orders"], 1)
        self.assertEqual(len(stats["series"]), 30)
        self.assertEqual(stats["top_products"][0]["name"], "Wireless Mouse")
        self.assertTrue(any(p["name"] == "LED Desk Lamp" for p in stats["low_stock"]))


class DemoSeedTests(BaseCase):
    config = {"SEED_DEMO_DATA": True}

    def test_demo_data_and_login(self):
        self.login("demo@etechstar.com", DEMO_PASSWORD)
        stats = self.client.get("/api/admin/stats", headers=self.admin()).json
        self.assertGreater(stats["totals"]["revenue"], 0)
        self.assertGreater(stats["totals"]["orders"], 10)
        self.assertTrue(any(day["revenue"] > 0 for day in stats["series"]))
        from app.seed import seed_demo
        self.assertFalse(seed_demo())  # idempotent


class ConfigTests(unittest.TestCase):
    def test_production_refuses_default_secrets(self):
        from app.config import check_production_settings
        with self.assertRaises(RuntimeError):
            check_production_settings({"IS_PRODUCTION": True, "SECRET_KEY": "change-me", "JWT_SECRET_KEY": "x" * 40,
                                       "ADMIN_PASSWORD": "admin123"})
        check_production_settings({"IS_PRODUCTION": True, "SECRET_KEY": "k" * 40, "JWT_SECRET_KEY": "j" * 40,
                                   "ADMIN_PASSWORD": "S0me-Strong-Pass", "ADMIN_EMAIL": "owner@shop.test",
                                   "SQLALCHEMY_DATABASE_URI": "postgresql+psycopg://db",
                                   "SEED_DEMO_DATA": False, "FRONTEND_URL": "https://shop.example.com",
                                   "PUBLIC_API_URL": "https://shop.example.com"})

    def test_production_rejects_ephemeral_database_and_demo_seed(self):
        from app.config import check_production_settings
        config = {"IS_PRODUCTION": True, "SECRET_KEY": "k" * 40, "JWT_SECRET_KEY": "j" * 40,
                  "ADMIN_PASSWORD": "S0me-Strong-Pass", "ADMIN_EMAIL": "owner@shop.test",
                  "SQLALCHEMY_DATABASE_URI": "sqlite:///shop.db",
                  "SEED_DEMO_DATA": True, "FRONTEND_URL": "http://shop.example.com", "PUBLIC_API_URL": ""}
        with self.assertRaisesRegex(RuntimeError, "persistent database"):
            check_production_settings(config)
        config.update(SQLALCHEMY_DATABASE_URI="postgresql+psycopg://db", SEED_DEMO_DATA=False,
                      FRONTEND_URL="https://shop.example.com")
        check_production_settings(config)

    def test_database_url_supports_hosting_provider_postgres_schemes(self):
        from unittest.mock import patch
        from app.config import _database_uri
        with patch.dict("os.environ", {"DATABASE_URL": "postgres://user:pass@host/db"}):
            self.assertEqual(_database_uri(), "postgresql+psycopg://user:pass@host/db")
        with patch.dict("os.environ", {"DATABASE_URL": "postgresql://user:pass@host/db"}):
            self.assertEqual(_database_uri(), "postgresql+psycopg://user:pass@host/db")


if __name__ == "__main__":
    unittest.main()
