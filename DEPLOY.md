# TEC Commercial CRM — Deployment & Auth Guide

## 1. Authentication (Required on Public URLs)
The CRM is protected by a signed `HttpOnly` session cookie.
- Set **`CRM_PASSCODE`** in your host's environment variables (do **not** leave the default `tec2026` in production).
- Public endpoints: `/intake` (inbound enquiry form), `POST /api/intake`, and `GET /api/health`.
- Automation / Clay enrichment endpoints can authenticate with `?key=<IMPORT_KEY>` or `x-api-key: <IMPORT_KEY>`.

---

## 2. Database: MongoDB Atlas (Free M0 Tier)
Free container hosts wipe local disk files (`db.json`) on redeploy or restart. Use **MongoDB Atlas M0 (Free Forever, 512MB)**:
1. Create a free M0 cluster at [mongodb.com/atlas](https://www.mongodb.com/atlas).
2. Allow network access (`0.0.0.0/0` for serverless/PaaS hosts) and create a database user.
3. Copy the connection string into `MONGODB_URI`. On first boot, the server automatically seeds MongoDB from `db.json` if empty.

---

## 3. Free Hosting Options

### Option A: Fly.io (Best for Zero Cold Starts)
Fly.io's free allowance ($5/mo credit with a card on file) covers a `256mb` shared-cpu VM running 24/7 in Mumbai (`bom`) with **no sleep**.
```bash
# Install flyctl, then:
fly auth login
fly launch --no-deploy   # or edit app name in fly.toml
fly secrets set CRM_PASSCODE="your-strong-passcode" MONGODB_URI="mongodb+srv://..."
fly deploy
```

### Option B: Koyeb (Closest 1:1 to Render, 1h Idle Sleep)
1. Push repo to GitHub.
2. Create a Web Service on [app.koyeb.com](https://app.koyeb.com) → connect GitHub repo (uses `Dockerfile` or Node buildpack).
3. Select the **Eco (Free)** instance, set Health Check path to `/api/health`.
4. Add environment variables: `NODE_ENV=production`, `CRM_PASSCODE`, `MONGODB_URI`.

### Option C: Google Cloud Run (Always Free Quota)
```bash
gcloud run deploy tec-crm \
  --source . \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars NODE_ENV=production,CRM_PASSCODE="your-passcode",MONGODB_URI="mongodb+srv://..."
```

### Option D: Render (Existing)
Keep using `render.yaml`, and make sure `MONGODB_URI` and `CRM_PASSCODE` are set in the Render Dashboard → Environment.

---

## 4. Local Development
```bash
npm install
npm run dev
```
Frontend runs at `http://localhost:5173` (proxied to Express at `http://localhost:3001`).
