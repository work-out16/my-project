# EtechStar Online Shopping System

A complete full-stack online shop for **EtechStar IT Solutions P.LC**: a React storefront, a Flask REST API,
a role-based admin console, and real **Chapa** payments (plus cash on delivery and bank transfer).

| Layer | Technology |
|-------|-----------|
| Frontend | React 18 + Vite (no routing/UI libraries - small custom router and component kit) |
| Backend | Flask 3, Flask-SQLAlchemy, Flask-JWT-Extended, Flask-CORS |
| Database | SQLite for development, MySQL for production (same code, set `DATABASE_URL`) |
| Payments | Chapa (server-side initialise + verify + webhook), cash on delivery, bank transfer |

---

## Features

**Customers**
- Browse featured products, new arrivals and a dedicated special-offers section
- Curated bundle deals with savings recalculated by the server and recorded on orders
- Browse, search, filter (category, price, stock, on-sale) and sort products, with pagination
- Product pages with ratings breakdown, verified-purchase reviews, related products and stock status
- Persistent cart with a slide-out drawer, live price/stock refresh and free-delivery progress
- Checkout with delivery details and three payment methods
- Order history, live progress timeline, printable invoice, cancel pending orders, "Pay now" retry
- Wishlist, profile editing, password change, sign-in redirect back to where you were

**Administrators** (`/admin`)
- Dashboard: revenue, orders, customers, 30-day revenue chart, orders by status, best sellers, low-stock alerts
- Products: create/edit/hide/delete, image upload (type-checked), featured flag, compare-at (sale) price
- Categories, orders (filters, status workflow, payment actions, notes, CSV export), customers (roles, disable)
- Payments panel: Chapa mode (test/live), callback/webhook URLs, setup warnings, **Test connection** button

**Engineering**
- Prices, totals and delivery fees are always calculated on the server - the browser is never trusted
- Atomic checkout: stock is reserved with row locks; any failure rolls everything back
- Order workflow with enforced transitions; cancelling releases stock exactly once
- Unpaid online orders expire automatically and release stock
- Passwords hashed with scrypt, JWT sessions, login rate limiting, security headers, locked-down CORS
- Production start-up refuses default secrets
- Bundle offers are configured in `backend/app/services/promotions.py` and match unique active product names
- 75 automated API tests

---

## Easiest way to run it

- **Windows:** double-click **`START-WINDOWS.bat`** (Python only; it also works from inside the `backend` folder). The website is already built in `frontend/dist`,
  so no Node or `npm` is needed. It opens <http://localhost:5000>.
- **macOS / Linux:** run `./start.sh`.
- **Want to edit the front-end code?** Double-click **`START-DEV-WINDOWS.bat`** (macOS/Linux: `./start.sh dev`).
  It starts the back end and the Vite dev server together and opens <http://localhost:5173>. Needs Node 18+.

The first run installs packages (internet needed). Later runs start in seconds.
Sign in with the accounts below. If you edit anything in `frontend/src`, rebuild the shipped site with `npm run build`.

---

## Quick start

### 1. Backend (Python 3.10+)

Open a terminal **inside the `backend` folder** and run the commands for your system.

Windows PowerShell (the default terminal in VS Code):
```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
copy .env.example .env
python run.py
```
macOS / Linux:
```bash
python3 -m venv venv
source venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
python run.py
```

> **Always type `python -m pip`, never plain `pip`.** Plain `pip` can belong to a different Python than the one that runs
> the shop (it then prints "Defaulting to user installation"), and the shop will not find its packages.
> In PowerShell, `venv\Scripts\activate` does **not** activate the environment - use `.\venv\Scripts\Activate.ps1`.
> If PowerShell blocks it: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

The API runs on <http://localhost:5000>. On first start it creates the tables, the first admin, a sample
catalog (16 products in 8 categories) and demo data (customers, reviews, 18 orders).

| Account | Email | Password |
|---------|-------|----------|
| Administrator | `admin@etechstar.com` | `admin123` (change via `ADMIN_PASSWORD` in `.env`) |
| Demo customer | `demo@etechstar.com` | `Demo@12345` |

> **Existing database:** this version has a new schema. Use a fresh database (delete the old
> `instance/online_shop.db`, or point `DATABASE_URL` at an empty MySQL schema).

### 2. Frontend (Node 18+), in a SECOND terminal

The front end needs the back end running at the same time, so keep step 1 open and start a second terminal.

```bash
cd frontend          # from the project folder
npm install
npm run dev          # "npm start" does the same
```

Open <http://localhost:5173>. Vite proxies `/api` and `/uploads` to the backend, so no CORS or URL setup is needed.

### 3. Run everything from one server (production style)

```bash
cd frontend && npm run build          # creates frontend/dist
cd ../backend && python run.py        # Flask now serves the website and the API on :5000
```

---

## Chapa payments - going live step by step

Your project already uses a Chapa **test-mode** account. The integration works like this:

1. The customer places the order; the server saves it (stock reserved, total calculated on the server).
2. The server calls Chapa's *initialize* API and sends the customer to Chapa's hosted checkout page.
3. After paying, Chapa returns the customer to `/payment/return`. The server asks Chapa to **verify** the
   transaction and checks the status, **currency and amount** before marking the order paid and approved.
4. Optionally Chapa also calls your server (callback + webhook) so payments are confirmed even if the
   customer closes the browser. Webhook signatures are verified, and the transaction is always re-verified
   with Chapa, never trusted from the request body.

Only the **secret key** is needed, and only on the server. The public key is no longer used in the browser.

### A. Connect (test mode) - already done in this package
Your Chapa **test** secret key is already saved in `backend/.env`:
```
CHAPA_SECRET_KEY=CHASECK_TEST-...
```
1. Start the shop (`START-WINDOWS.bat`), sign in as admin, and press **Test connection** in the *Online payments* panel
   on the dashboard (or run `flask --app run.py chapa-check`). It should say Chapa accepted the key (test mode).
2. Place an order as a customer and choose **Pay online with Chapa**. You are sent to Chapa's hosted page; use the test
   accounts from <https://developer.chapa.co/integrations/test-mode> to complete the payment.
3. Chapa sends you back to the shop, which verifies the payment with Chapa and shows the order as **Paid** and **Approved**.

It works on `localhost`: the shop remembers the address you opened it from (port 5000 or 5173) and tells Chapa to return there.
If Chapa cannot be reached (no internet, firewall, VPN), the order is still saved and has a **Pay now** button.
If a customer paid but the shop could not confirm it, the order page has **Check payment status**, which asks Chapa about every payment attempt for that order, so nobody has to pay twice.

> **Keep `backend/.env` private.** It contains your secret key. Do not commit it, post it, or send the project zip to
> others without deleting that file first. (It is a test key, so no real money is at risk, but treat it as a secret.)

### B. Let Chapa reach your server (callback + webhook)
Chapa cannot call `localhost`, so use a public URL (a deployed server, or a tunnel such as ngrok):
```
PUBLIC_API_URL=https://your-public-api-address
CHAPA_WEBHOOK_SECRET=the-secret-you-set-in-the-chapa-dashboard
```
In the Chapa dashboard (Settings, then Webhooks) add `PUBLIC_API_URL/api/payments/chapa/webhook` and the same secret.
The admin dashboard shows the exact URLs to copy.

### C. Switch to live
- Replace the key with your live key `CHASECK-…`
- Set `FRONTEND_URL` and `PUBLIC_API_URL` to your **https** addresses
- Set `APP_ENV=production` (the server then insists on strong secrets)

> **Security:** the `.env` file in the original zip contained a Chapa secret key. If that zip was shared or
> committed anywhere, **rotate the key** in the Chapa dashboard and put the new one in `.env`.
> `.env` is ignored by git in this project.

If an online payment is abandoned, the order stays "pending / unpaid" with a **Pay now** button. After
`UNPAID_ORDER_EXPIRY_MINUTES` (default 60) it is cancelled and the stock is released. A payment that
arrives late re-opens the order if stock is still available, otherwise it is flagged for refund.

---

## Troubleshooting

| Symptom | Cause and fix |
|---------|---------------|
| `ModuleNotFoundError: No module named 'flask'` (or `dotenv`, `flask_cors`, ...) | The packages were installed into a **different Python** than the one running the shop (typical sign: pip printed "Defaulting to user installation"). Install with the same Python: `python -m pip install -r requirements.txt` (never plain `pip`). Or just run `START-WINDOWS.bat`, which does this correctly. |
| *We could not confirm the payment* / *Could not reach Chapa (reason...)* after paying | Your computer could not reach Chapa for a moment. The shop retries by itself and then shows the real reason in brackets (timed out, DNS, security certificate...). **Do not pay again.** Press **Check again**, or open *My orders*, open the order and press **Already paid? Check payment status**. A *security certificate* reason usually means an antivirus, VPN or proxy is intercepting secure connections: turn off its HTTPS/web scanning or try another network. The Python window prints the technical details (lines starting with `Chapa GET ... failed`). |
| Chapa says `validation.email` / *did not accept the order details (email ...)* | Chapa's own email check refused the address (it can reject domains with no mail server, such as the demo account's). The shop automatically retries without the email. If Chapa still insists, register with a real email address (Gmail, Outlook...) or set `CHAPA_FALLBACK_EMAIL` in `backend/.env` to a real address. Then press **Pay now** on the order again. |
| `Test connection` says *Could not reach Chapa* | Your computer cannot reach `api.chapa.co` (no internet, firewall, VPN, school/office proxy). Try another network; the key itself is not the problem. *Chapa rejected the secret key* means the key is wrong. |
| `START-WINDOWS.bat` works from the project, `backend` and `frontend` folders | Inside `frontend` it starts the back end and Vite together. Elsewhere it starts the shop on port 5000. |
| Vite prints `http proxy error ... ECONNREFUSED 127.0.0.1:5000`, or the page says it cannot reach the shop | The **back end is not running**. In a second terminal: `cd backend` then `python run.py`, wait for `Running on http://127.0.0.1:5000`, and refresh. |

## Production deployment with Docker Compose

The repository includes a multi-stage Docker build that compiles the existing React/Vite storefront and serves it from Flask/Gunicorn, alongside PostgreSQL. This preserves the existing Python/Flask and JavaScript/React stack. Use a production host with Docker Compose and configure HTTPS at the host's reverse proxy or load balancer; do not expose the container directly to the public internet without TLS.

1. Install Docker Engine and the Docker Compose plugin on a Linux host.
2. Copy `.env.production.example` to `.env` in the project root. Replace every instructional placeholder with real values, including the administrator's real email. Generate independent `SECRET_KEY` and `JWT_SECRET_KEY` values; set a unique administrator password of at least 12 characters. Keep the root `.env` private and out of Git. For the sample Compose configuration, use a long URL-safe alphanumeric PostgreSQL password.
3. Set `FRONTEND_URL` and `CORS_ORIGINS` to the public HTTPS origin. Set `PUBLIC_API_URL` to the public API origin if payment callbacks/webhooks must reach this deployment. Configure Chapa's webhook URL as `https://your-domain/api/payments/chapa/webhook` and set its matching secret only if Chapa is enabled.
4. Start the application with `docker compose --env-file .env -f compose.production.yaml up --build -d`.
5. Configure the host proxy to forward HTTPS traffic to port 8000. The app trusts one proxy hop when `TRUST_PROXY=true`. Ensure the proxy forwards the original host and protocol headers.
6. Verify `https://your-domain/api/health`, then check storefront routes, customer/admin sign-in, product image upload persistence, and each enabled payment method in its appropriate test/live mode.

PostgreSQL and `backend/instance` are stored in named Docker volumes so database records and uploaded product images survive container replacement. Back up both volumes regularly and test restore procedures. The service creates missing tables and the initial administrator on startup; this is not a schema migration system, so take a database backup before deploying schema changes and use an explicit migration plan for future model changes. Demo accounts/orders are disabled in production. Sample catalog data remains enabled by default for first launch and can be disabled with `SEED_SAMPLE_DATA=false` after the catalog is populated.

Production startup rejects SQLite, demo seeding, default/weak app secrets, a default admin password, and non-HTTPS storefront configuration. Live Chapa payments also require valid live credentials and public HTTPS callback/webhook configuration. Never put provider secret keys in frontend variables or image layers.

### Stripe availability

Stripe is not advertised or enabled by this project. Before considering a live Stripe option, confirm that the merchant's country and business can onboard and receive payouts under Stripe's current official requirements. A currency appearing in Stripe's presentment-currency list does not establish merchant-country eligibility. If the merchant is eligible and supplies an authorized account, implement it on the Flask server with hosted Checkout and signature-verified, idempotent webhooks; otherwise retain Chapa and the existing offline methods without presenting a test flow as live payments.
| `START-WINDOWS.bat is not recognized` | You are in a folder that does not contain it. It exists in the project folder, `backend` and `frontend`; check where you are with `pwd`, or double-click it in Explorer. |
| `cd : Cannot find path ...\frontend\frontend` | You were already inside `frontend`. Check where you are with `pwd` and use `cd ..` to go up. |
| `npm install then npm start` | Not a command. npm treated "then", "npm" and "start" as packages to install. Fix: `npm uninstall then npm start`. The right commands are `npm install` then `npm run dev` (or `npm start`). |
| `npm audit` reports vulnerabilities | They are in the Vite dev server tooling and only matter while developing on your own computer; they are not part of the built website. Do not run `npm audit fix --force`, it can upgrade Vite to an incompatible version. |
| `Python was not found` / `python` is not recognized | Install Python 3.10+ and tick "Add python.exe to PATH". Try `py` instead of `python`. |
| `Set-ExecutionPolicy` / `npm.ps1 cannot be loaded` (PowerShell) | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once. |
| Port 5000 or 5173 already in use | Close the other program, or run with another port: `set PORT=5001` before `python run.py`. |
| Product pictures missing | Photos load from the internet. Without internet a category icon is shown instead; upload your own images in Admin, Products. |
| Online payment is not offered at checkout | `CHAPA_SECRET_KEY` is empty in `backend/.env`, or the back end was not restarted after adding it. |

## Configuration

All settings live in `backend/.env` (see `.env.example` for every option with comments).

| Setting | Purpose |
|---------|---------|
| `DATABASE_URL` | Empty = SQLite. MySQL: `mysql+pymysql://user:pass@host:3306/online_shop?charset=utf8mb4` |
| `SECRET_KEY`, `JWT_SECRET_KEY` | Random strings, 32+ characters in production |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | The first administrator, created on first start |
| `CURRENCY`, `SHIPPING_FEE`, `FREE_SHIPPING_THRESHOLD` | Store currency and delivery rules |
| `STORE_*`, `BANK_INSTRUCTIONS` | Contact details shown in the footer, and the bank-transfer note |
| `SEED_SAMPLE_DATA`, `SEED_DEMO_DATA` | Load sample products / demo customers and orders |
| `CORS_ORIGINS`, `FRONTEND_URL`, `PUBLIC_API_URL`, `TRUST_PROXY` | Networking |
| `CHAPA_SECRET_KEY`, `CHAPA_WEBHOOK_SECRET`, `CHAPA_FALLBACK_EMAIL` | Chapa payments (the fallback email is used only if Chapa rejects a customer's email) |

### Useful commands
```bash
flask --app run.py create-admin     # add or promote an administrator
flask --app run.py chapa-check      # verify the Chapa key and show what is missing
flask --app run.py expire-orders    # cancel stale unpaid online orders (run from cron if you like)
flask --app run.py reset-db         # wipe and rebuild with seed data (development only)
```

## Deploying

```bash
cd frontend && npm ci && npm run build
cd ../backend && pip install -r requirements.txt
gunicorn -w 3 -b 0.0.0.0:8000 wsgi:app        # put nginx or a platform HTTPS proxy in front
```
Set `APP_ENV=production`, a MySQL `DATABASE_URL`, strong secrets, `TRUST_PROXY=true` behind a proxy, and keep
`backend/instance/uploads` on persistent storage. The login rate limiter is per-process; with several servers use a shared store such as Redis.

## Tests

```bash
cd backend
python -m unittest discover -s tests -v
cd ../frontend
npm ci
npm test
```
Covers authentication, catalog/gallery seeding, stock-safe ordering, the order workflow, Chapa
initialise/verify/webhook (including wrong-amount and late-payment cases), reviews, wishlist,
admin permissions, uploads and CSV export. The frontend tests cover API query/header handling,
validation errors, expired sessions, network failures, timeouts and request cancellation.

## API overview

All endpoints are under `/api` and return JSON. `Authorization: Bearer <token>` is required where marked.

| Area | Endpoints |
|------|-----------|
| Public | `GET /health`, `GET /config`, `GET /categories`, `GET /products`, `GET /products/:id`, `GET /products/:id/related`, `GET /products/:id/reviews`, `POST /cart/validate` |
| Auth | `POST /auth/register`, `POST /auth/login`, `GET/PUT /auth/me` (token), `PUT /auth/password` (token) |
| Customer (token) | `POST/DELETE` `/products/:id/reviews`, `GET/POST/DELETE /wishlist`, `POST /orders`, `GET /orders`, `GET /orders/:id`, `POST /orders/:id/cancel`, `POST /orders/:id/pay` |
| Payments | `POST /payments/chapa/verify` (token), `GET /payments/chapa/callback`, `POST /payments/chapa/webhook` |
| Admin (admin token) | `/admin/stats`, `/admin/products`, `/admin/categories`, `/admin/orders` (+ `/status`, `/payment`, `/export.csv`), `/admin/users`, `/admin/uploads`, `/admin/payments/status`, `/admin/payments/chapa/check` |

## Project structure

```
backend/
  app/            config, models, utils, seed, cli
    routes/       auth, catalog, wishlist, orders, payments, admin, meta
    services/     orders (workflow, stock), chapa (gateway)
  tests/          API test-suite
frontend/
  src/
    lib/          api client, router, formatting, hooks
    context/      auth, cart, wishlist, config, toasts
    components/   layout, product card, UI kit, icons
    pages/        storefront pages  +  admin/ pages
    styles/       base (design system), shop, admin
```
