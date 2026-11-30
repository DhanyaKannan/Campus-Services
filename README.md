# Campus Services

A college campus operations platform built with JavaScript, MongoDB/Mongoose, Express.js, Node.js, and React 18 (Webpack 5 + Babel + Tailwind CSS).

## Prerequisites
- Node.js 18+ and npm
- MongoDB Atlas cluster or local MongoDB replica set (transactions require a replica set)

## Environment Setup

Copy the example environment files and configure your secrets:

```powershell
Copy-Item server\.env.example server\.env
Copy-Item client\.env.example client\.env
```

In `server/.env`, configure:
- `MONGODB_URI`: MongoDB connection string
- `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`: long random secrets
- `ALLOWED_EMAIL_DOMAINS`: comma-separated college email domains allowed to register (for example `college.edu,campus.edu`)
- `CORS_ORIGINS` and `CLIENT_URL`: frontend origin (for example `http://localhost:3000`)
- `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, `BOOTSTRAP_ADMIN_NAME`: credentials for the first admin account

In `client/.env`, configure:
- `API_URL`: backend API base URL (for example `http://localhost:5000/api`)

## Install Dependencies

```powershell
cd server
npm install

cd ..\client
npm install
```

## Bootstrap the First Admin Account

`server/scripts/bootstrapAdmin.js` is the **only** script used to create the initial administrator account (or promote an existing user to `admin`).

1. Set `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` (at least 8 characters with uppercase, lowercase, digit, and special character) in `server/.env`.
2. Run:

```powershell
cd server
npm run bootstrap:admin
```

Once signed in as the bootstrapped admin, you can add Management Contacts, add/verify Maintenance Workers, and promote verified users to `warden`, `staff`, or `admin` from the Admin panel.

## Running in Development

Backend API (`http://localhost:5000`):
```powershell
cd server
npm run dev
```

Frontend (`http://localhost:3000`):
```powershell
cd client
npm run dev
```

## Testing & Production Build

Run backend integration tests (Jest + Supertest + `mongodb-memory-server` replica set; tests create their own isolated data):
```powershell
cd server
npm test
```

Build frontend production bundle:
```powershell
cd client
npm run build
```
