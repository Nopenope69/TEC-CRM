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

### Option A: Vercel + MongoDB Atlas (Recommended — No Credit Card, Zero Sleep)
1. Push your repo to GitHub.
2. Go to [vercel.com](https://vercel.com) → **Add New → Project** → import `Nopenope69/TEC-CRM`.
3. Vercel auto-detects `vercel.json` (`npm run build` → `dist`, `/api/*` → `api/index.js`).
4. Under **Environment Variables**, add:
   - `CRM_PASSCODE` = your strong team passcode
   - `MONGODB_URI` = your MongoDB Atlas M0 connection string
5. Click **Deploy**.
   - Main CRM: `https://your-project.vercel.app`
   - Public Intake: `https://your-project.vercel.app/intake`

### Option B: Render (No Credit Card, 15-min Idle Sleep)
Keep using `render.yaml`, and make sure `MONGODB_URI` and `CRM_PASSCODE` are set in the Render Dashboard → Environment.

### Option C: Fly.io / Koyeb / Google Cloud Run (Card Required)
See [fly.toml](file:///Users/tecbusiness/Desktop/Projects/TEC/TEC-CRM/fly.toml) and [Dockerfile](file:///Users/tecbusiness/Desktop/Projects/TEC/TEC-CRM/Dockerfile) if you ever move to a container host.

---

## 4. Local Development
```bash
npm install
npm run dev
```
Frontend runs at `http://localhost:5173` (proxied to Express at `http://localhost:3001`).
