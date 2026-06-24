# TEC CRM — Deploy to Render

## One-time setup

1. Push the `tec-crm/` folder to a GitHub repo (can be private)
2. Go to [render.com](https://render.com) → New → Web Service
3. Connect your GitHub repo
4. Render will auto-detect `render.yaml` — just click **Deploy**

## Settings Render needs

| Field | Value |
|---|---|
| Build Command | `npm install && npm run build` |
| Start Command | `npm start` |
| Environment | `NODE_ENV = production` |

## After deploy

- Main CRM: `https://your-app.onrender.com`
- Inbound form: `https://your-app.onrender.com/intake`

## Local dev

```bash
cd tec-crm
npm install
npm run dev
```

App runs at `http://localhost:5173` (React) with API proxied to `http://localhost:3001`.

## Data

All data lives in `db.json` in the project root. It persists inside the Render container.
To back up: download the file from Render shell or export the pipeline via the in-app button.
