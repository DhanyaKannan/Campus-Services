# Maintainer Setup Guide

This guide is for a new student/faculty developer setting up Campus Services locally.

## 1. Tools Required
- **Node.js** (v18 LTS or newer) and **npm**
- **Git**
- Access to a **MongoDB replica set** (MongoDB Atlas M0/M10 or local `mongod --replSet rs0`)

## 2. Clone & Install
```powershell
git clone <REPO_URL>
cd Campus-Services

cd server
npm install

cd ..\client
npm install
```

## 3. Configure Environment
```powershell
Copy-Item server\.env.example server\.env
Copy-Item client\.env.example client\.env
```
Update `server/.env`:
- Set `MONGODB_URI` to your MongoDB replica set URI.
- Generate two random secrets for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`:
  ```powershell
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- Set `ALLOWED_EMAIL_DOMAINS` (e.g., `college.edu`).
- Set `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` (8+ chars, upper, lower, digit, symbol).

## 4. Create the First Admin Account
There is no seed script in this repository. Use `bootstrapAdmin.js` once to create your first admin:
```powershell
cd server
npm run bootstrap:admin
```

## 5. Start Local Servers
- Backend: `cd server && npm run dev` (`http://localhost:5000`)
- Frontend: `cd client && npm run dev` (`http://localhost:3000`)

In development (when `SMTP_HOST` is blank), email verification and password-reset links print directly in the **server** terminal.

## 6. Run Tests & Production Build
- Backend tests (isolated `MongoMemoryReplSet`—does not modify your Atlas DB):
  ```powershell
  cd server
  npm test
  ```
- Frontend production bundle:
  ```powershell
  cd client
  npm run build
  ```
