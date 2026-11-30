# Campus Services — Project Specification

## Overview
Campus Services is a college campus platform covering Management Contacts, Maintenance Directory, Hostel Complaints, Food Rescue, Event Vendors, Student Freelancers, and an Admin Panel.

## Tech Stack & Rules (Strict)
- **Language**: JavaScript only (no TypeScript).
- **Database & Backend**: MongoDB Atlas + Mongoose, Express.js, Node.js.
- **Frontend**: React 18, Webpack 5 + Babel + PostCSS + Tailwind CSS. No Vite, no Create React App, no PWA or service workers.
- **Mobile Readiness**: Stateless REST API, Bearer access tokens, consistent response envelope `{ success, data, message, meta }`, pagination (`page`, `limit`), and filter query parameters.
- **Validation & Security**: `zod` only for validation, `helmet`, `cors` (allow-list from env), `morgan`, `express-mongo-sanitize`, `express-rate-limit`.
- **Secrets & Env**: No secrets in code. Provide `server/.env.example` and `client/.env.example`. Frontend exposes ONLY `API_URL` via Webpack `DefinePlugin`.
- **Time**: Store all timestamps in UTC, display in `Asia/Kolkata` (IST).
- **Testing**: Jest + Supertest + `mongodb-memory-server` (`MongoMemoryReplSet`).

## Roles & Access Control
- Roles: `student`, `warden`, `staff`, `admin`.
- Public signup creates ONLY `student`; `role` field is rejected in signup validation.
- Signup allowed only for emails in `ALLOWED_EMAIL_DOMAINS` (comma-separated env var).
- Email verification is required before login (`nodemailer`; console verification link in development).
- Only `admin` can promote or demote users (`PATCH /api/admin/users/:id/role`) with an `AuditLog` entry.
- First admin bootstrapped via `scripts/bootstrapAdmin.js` using `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`.
- Wardens have `hostelBlocks: [String]`; students have one `hostelBlock`.

## Authentication & Hardening
- Access JWT: 15 minutes. Refresh token: 7 days, SHA-256 hashed in `RefreshToken` collection, rotated on refresh, revoked on logout.
- Web refresh token: `httpOnly`, `SameSite=Lax` cookie (`Secure` controlled by `COOKIE_SECURE`, forced `true` when `NODE_ENV=production`). Mobile (`X-Client: mobile`): refresh token returned in response body. Web access token is kept in memory only. `/auth/refresh` and `/auth/logout` require the `X-Requested-With` header.
- Proxy trust: `app.set('trust proxy', env.TRUST_PROXY)` (default `1`).
- Passwords: `bcrypt` (12 rounds), minimum 8 characters with uppercase, lowercase, digit, and special character. Forgot/reset password uses a SHA-256 hashed 1-hour token, rate limiting, uniform responses, and revokes all active refresh tokens on reset.
- Rate limits on: register, login, resend verification, forgot/reset password, refresh, claim, pickup-code verify, and uploads.
- Account Lockout: failed-login counters keyed by `(account + IP)` pair; 15-minute temporary lock after 5 failures. Admin can unlock accounts.
- No seed data or demo login: `scripts/bootstrapAdmin.js` is the only bootstrap script for creating the first admin account. Tests create their own isolated records.

## Data & Privacy Rules
- Soft delete (`deletedAt`, `deletedBy`) on all core models; queries filter `deletedAt: null` by default.
- Immutable `AuditLog` collection (`actorId`, `actorRole`, `action`, `targetModel`, `targetId`, `before`, `after`, `ip`, `createdAt`).
- Users include `deviceTokens: [String]`, `noShowStrikes`, `claimBlockedUntil`.
- `GET /api/health` returns server status and DB state without auth.
- Phone numbers of workers, vendors, and freelancers are returned only to authenticated, active, email-verified users. Workers and vendors require `consentGiven: true` (and `consentRecordedBy`) before listing.

## Uploads (Phase 2+)
- `multer` `memoryStorage`, max 3 files, 5 MB each.
- Manual magic-byte verification (no `file-type` library) for `jpeg`, `png`, and `webp`.
- Re-encode via `sharp` (auto-rotate, max width 1600, JPEG quality 82) to strip EXIF/GPS.
- Random UUID filenames (`crypto.randomUUID()`), never served as static files.
- Storage drivers: `local` (dev) and `gridfs` (prod default) selected by `STORAGE_DRIVER`.
- Authorized download only through `GET /api/files/:fileId`.

## Internationalization
- English (`en.json`) and Tamil (`ta.json`) using `react-i18next`, with a language toggle persisted in `localStorage`.

## Phased Delivery
1. **Phase 1**: Setup, hardened auth, Management Contacts, Maintenance Directory.
2. **Phase 2**: Hostel Complaints with private photos.
3. **Phase 3**: Food Rescue (safety, transactions, expiry, concurrency).
4. **Phase 4**: Event Vendors, Student Freelancers, Admin analytics, deployment, handover.
