# Deployment & Operations Guide

## 1. MongoDB Atlas Setup
1. **Cluster & Backups**:
   - Use a MongoDB Atlas replica-set cluster (M10+ recommended for production; M0 works for pilot).
   - Enable **Continuous / Cloud Backups** in Atlas (*Cluster -> Backup*) and verify restore snapshots monthly.
2. **Limited Database User**:
   - In *Database Access*, create a dedicated application user (never use an organization admin key).
   - Grant **only** `readWrite` on the `campus_services` database.
3. **Network / IP Allow-List**:
   - In *Network Access*, allow-list only your API host's outbound static IPs (or VPC peering / Private Endpoint). Avoid leaving `0.0.0.0/0` open in production.

## 2. Backend API Deployment (Render or Railway)
1. Create a Web Service pointing to the `server/` directory (`Root Directory: server`).
2. **Build Command**: `npm install`
3. **Start Command**: `npm start`
4. **Required Production Environment Variables**:
   - `NODE_ENV=production`
   - `PORT=5000` (or platform-provided `PORT`)
   - `TRUST_PROXY=1`
   - `COOKIE_SECURE=true` *(mandatory: server refuses to start in `production` if `COOKIE_SECURE` is not `true`)*
   - `STORAGE_DRIVER=gridfs` *(stores uploaded photos inside MongoDB GridFS so files survive container redeploys)*
   - `MONGODB_URI=<your limited-user Atlas SRV URI>`
   - `JWT_ACCESS_SECRET=<64-char random hex>`
   - `JWT_REFRESH_SECRET=<64-char random hex>`
   - `ALLOWED_EMAIL_DOMAINS=<yourcollege.edu>`
   - `CORS_ORIGINS=https://services.yourcollege.edu`
   - `CLIENT_URL=https://services.yourcollege.edu`
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`
5. Run `npm run bootstrap:admin` once via a one-off shell/job with `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`.

## 3. Frontend Static Hosting
1. Host `client/dist` on static hosting (Cloudflare Pages, Netlify, Vercel, or S3+CloudFront).
2. **Build Command**: `cd client && npm install && npm run build`
3. **Publish Directory**: `client/dist`
4. Set build-time env var `API_URL=https://api.services.yourcollege.edu/api` (only `API_URL` is embedded via Webpack `DefinePlugin`).
5. Configure SPA fallback rewrite (`/* -> /index.html` with `200`).

## 4. Same-Site Subdomains, Cookies & HTTPS Only
- Web refresh tokens use `httpOnly`, `Secure`, `SameSite=Lax` cookies.
- Deploy the API and client as subdomains of the **same college root domain**, over **HTTPS only**:
  - Frontend: `https://services.yourcollege.edu`
  - Backend API: `https://api.services.yourcollege.edu`
- Because `SameSite=Lax` treats subdomains of the same registrable domain as same-site, cookie refresh works reliably in modern browsers without needing `SameSite=None`.
- Always set `CORS_ORIGINS` strictly to your HTTPS client origin(s). Never use `*`.

## 5. Cron Jobs, Lazy Expiry & Uptime Monitoring
- **Cron Note**: Complaint escalation (`*/15 * * * *`) and Food Rescue cleanup (`* * * * *`) run in-process via `node-cron`. On free hosting tiers that sleep on inactivity, cron will pause while asleep. Use a **paid always-on instance** OR configure an external uptime ping every 5 minutes—and note that **lazy expiry** already prevents expired food posts from being listed or claimed and releases expired claims inside the next claim transaction even if cron has not run.
- **Health Check & Uptime Monitoring**:
  - Endpoint: `GET /api/health` (unauthenticated).
  - Returns HTTP `200` with `{ success: true, data: { status: "ok", dbState: "connected" } }` when MongoDB is connected, and HTTP `503` if disconnected.
  - Point your uptime monitor (e.g., UptimeRobot, Better Stack, or Render Health Check Path) to `/api/health` every 1–5 minutes with email/Slack alerts on non-200 responses.
