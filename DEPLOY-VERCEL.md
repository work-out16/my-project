# Deploying EtechStar

This repository contains a Vite/React storefront and a Flask API. Deploy the
storefront to Vercel and run the API with a persistent PostgreSQL database on a
backend host such as Render. Vercel's static frontend deployment does not run
the production Docker Compose stack in `compose.production.yaml`.

## 1. Prepare the repository

1. Push the project to a private GitHub repository.
2. Do not commit `.env` files, database files, uploaded customer/store files,
   or real provider credentials.
3. Keep all backend secrets in the backend host's environment settings. Vite
   variables prefixed with `VITE_` are included in browser code and are public.

The `frontend/vercel.json` file configures SPA route fallback so refreshing a
product or shop URL serves the app correctly.

## 2. Deploy the frontend to Vercel

1. In Vercel, choose **Add New → Project** and import the GitHub repository.
2. Set **Root Directory** to `frontend`.
3. Use the Vite framework preset, build command `npm run build`, and output
   directory `dist`. Leave the install command at its detected default.
4. Deploy and copy the site's HTTPS URL, such as
   `https://your-shop.vercel.app`.

The API will not work until the backend is deployed and connected in step 5.

## 3. Create the production database

Create a managed PostgreSQL database on your backend host. Use the database's
private/internal connection URL when the API and database share a provider and
region.

## 4. Deploy the Flask API

For a Render Web Service using this repository:

- **Root Directory:** `backend`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `gunicorn --workers 2 --bind 0.0.0.0:$PORT wsgi:app`
- **Health Check Path:** `/api/health`

Attach persistent storage for uploaded images. The app stores them under
`backend/instance/uploads`; for a Render service whose source is under
`/opt/render/project/src`, mount a persistent disk at
`/opt/render/project/src/backend/instance`. Render persistent disks require a
paid service plan. Without persistent storage or object storage, uploaded
images can disappear when the service restarts or redeploys.

## 5. Set backend environment variables

Add these in the backend host's private environment settings:

```text
APP_ENV=production
DATABASE_URL=<private PostgreSQL connection URL>
SECRET_KEY=<unique random value, at least 32 characters>
JWT_SECRET_KEY=<a different unique random value, at least 32 characters>
ADMIN_NAME=<store administrator name>
ADMIN_EMAIL=<real administrator email>
ADMIN_PASSWORD=<unique password, at least 12 characters>
SEED_DEMO_DATA=false
SEED_SAMPLE_DATA=true
TRUST_PROXY=true
FRONTEND_URL=https://your-shop.vercel.app
CORS_ORIGINS=https://your-shop.vercel.app
```

Generate `SECRET_KEY` and `JWT_SECRET_KEY` separately. For example, run
`py -c "import secrets; print(secrets.token_urlsafe(48))"` twice in PowerShell.
Never put these values in Vercel or in a `VITE_` variable. The app creates the
initial administrator on startup; replace all example values with your own.

After the backend deploys, note its HTTPS URL, for example
`https://your-api.onrender.com`.

## 6. Connect Vercel to the API

In Vercel, open **Project → Settings → Environment Variables** and add:

```text
VITE_API_URL=https://your-api.onrender.com/api
```

Add it to the Production environment and redeploy. Add it to Preview only if
the API's `CORS_ORIGINS` also permits the preview site's exact HTTPS origin.

If you change the Vercel domain, update the backend's `FRONTEND_URL` and
`CORS_ORIGINS` to match, then redeploy the backend.

## 7. Optional Chapa setup

To enable online payments, add `CHAPA_SECRET_KEY` and, if used,
`CHAPA_WEBHOOK_SECRET` only to the backend host's environment settings. Set
`PUBLIC_API_URL` to the backend's public HTTPS URL and register the webhook
`https://your-api.onrender.com/api/payments/chapa/webhook` in Chapa. Start with
test credentials and verify the full payment flow before using live keys.

## 8. Verify the deployment

1. Open `https://your-api.onrender.com/api/health`.
2. Open the Vercel site and test the home and shop pages.
3. Refresh a nested URL, such as `/shop` or a product page.
4. Test customer sign-in, checkout, admin sign-in, and image uploads.
5. Restart or redeploy the API and confirm uploaded images still load.

For production Docker Compose deployment instead, see `README.md` and
`.env.production.example`.
