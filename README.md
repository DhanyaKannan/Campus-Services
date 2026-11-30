# Campus Services

Integrated college campus operations platform built with JavaScript, MongoDB Atlas + Mongoose, Express.js, Node.js, and React 18 (Webpack 5 + Babel + Tailwind CSS).

## Modules
- **Management Contacts** & **Maintenance Directory** (verified & consented campus workers, `tel:` call links)
- **Hostel Complaints** (hostel-block isolation, private EXIF-stripped photo uploads, 24h duplicate check, 7-day single reopen, worker rating, 72h overdue escalation)
- **Food Rescue** (transactional portion claiming, lazy expiry, 1-minute idempotent cron, 35m pickup codes, 3-strike abuse guard, admin takedown)
- **Event Vendors** & **Student Freelancers** (admin verification, `showPhone` privacy, rate-limited contact requests)
- **Admin Console** (verification queues, complaints oversight, directory & user management, immutable audit logs, analytics)

## Prerequisites
- Node.js 18+ and npm
- MongoDB Atlas cluster or local MongoDB replica set (transactions require a replica set)

## Environment Configuration
1. Copy the example env files:
   ```powershell
   Copy-Item server\.env.example server\.env
   Copy-Item client\.env.example client\.env
   ```
2. Configure `server/.env`:
   - `MONGODB_URI`: MongoDB Atlas connection string
   - `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET`: long random secrets (16+ chars)
   - `ALLOWED_EMAIL_DOMAINS`: comma-separated college email domains (e.g. `college.edu,campus.edu`)
   - `CORS_ORIGINS` & `CLIENT_URL`: frontend origin (e.g. `http://localhost:3000`)
   - `TRUST_PROXY`: proxy hops (`1` default behind reverse proxies)
   - `COOKIE_SECURE`: `false` for local HTTP `localhost` if needed, **must be `true`** when `NODE_ENV=production`
   - `STORAGE_DRIVER`: `local` (development) or `gridfs` (production)
   - `MAX_SAFE_HOURS` (default `4`), `MAX_PORTIONS_PER_CLAIM` (default `5`)
   - `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, `BOOTSTRAP_ADMIN_NAME`
3. Configure `client/.env`:
   - `API_URL`: backend API base URL (e.g. `http://localhost:5000/api`)

## Install Dependencies
```powershell
cd server
npm install

cd ..\client
npm install
```

## Bootstrap First Admin
`server/scripts/bootstrapAdmin.js` is the **only** script for creating the initial administrator account:
```powershell
cd server
npm run bootstrap:admin
```

## Run in Development
Terminal 1 — Backend API (`http://localhost:5000`):
```powershell
cd server
npm run dev
```

Terminal 2 — Webpack Dev Server (`http://localhost:3000`):
```powershell
cd client
npm run dev
```

## Testing & Production Build
Run the full Jest + Supertest + `mongodb-memory-server` (`MongoMemoryReplSet`) suite:
```powershell
cd server
npm test
```

Build the production client bundle:
```powershell
cd client
npm run build
```

## Documentation
- [Architecture Overview](docs/architecture.md)
- [Maintainer Setup Guide](docs/setup-guide.md)
- [Deployment Guide](docs/deployment.md)
- [Maintenance Office Admin Guide](docs/admin-guide.md)
- [Handover Checklist](docs/handover-checklist.md)
