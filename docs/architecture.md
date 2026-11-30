# Architecture Overview

## Folder Map
```text
Campus-Services/
├── .github/dependabot.yml         # Automated weekly npm dependency checks
├── docs/                          # Spec, architecture, setup, deployment, admin, handover docs
├── server/
│   ├── scripts/bootstrapAdmin.js  # Sole CLI script to create/promote the first admin
│   ├── src/
│   │   ├── app.js                 # Express app (Helmet, CORS, sanitize, routes, error handler)
│   │   ├── server.js              # DB connection, cron startup, HTTP listen
│   │   ├── config/                # Zod env validation + Mongoose connector
│   │   ├── middleware/            # Auth JWT, RBAC, Zod validate, CSRF header, rate limiters, upload
│   │   ├── models/                # Mongoose schemas (business models use softDeletePlugin)
│   │   ├── storage/               # Driver abstraction: local filesystem or MongoDB GridFS
│   │   ├── services/              # Auth, Complaints, Food Rescue transactions & cron jobs
│   │   ├── controllers/           # HTTP request/response handlers
│   │   ├── routes/                # REST routers mounted under /api/*
│   │   └── validators/            # Strict Zod request schemas
│   └── tests/                     # Jest + Supertest + MongoMemoryReplSet suites (Phases 1–4)
└── client/
    ├── webpack.config.js          # Webpack 5 + Babel + PostCSS + Tailwind + DefinePlugin (API_URL)
    └── src/
        ├── api/axios.js           # In-memory Bearer token + single-flight 401 refresh queue
        ├── context/               # AuthContext, ToastContext
        ├── i18n/                  # English (en.json) & Tamil (ta.json) translations
        ├── components/            # Layout, ProtectedRoute, RoleRoute, PrivatePhoto, StateViews
        ├── pages/                 # Public landing, auth, modules, and Admin Console
        └── utils/date.js          # UTC -> Asia/Kolkata (IST) formatting & countdowns
```

## Request & Data Flow
1. **Authentication**: Web clients receive an `httpOnly`, `SameSite=Lax` refresh cookie (`Secure` forced in production) and hold the 15-minute access JWT strictly in JS memory. Mobile clients pass `X-Client: mobile` to receive rotated refresh tokens in JSON. `/auth/refresh` and `/auth/logout` enforce `X-Requested-With`.
2. **Validation & Security**: Requests pass through `helmet`, allow-listed `cors`, `express-mongo-sanitize`, endpoint-specific `express-rate-limit`, and `zod` schema validation.
3. **Private Uploads**: Images are buffered in memory (`multer`), validated via manual JPEG/PNG/WebP magic-byte checks (without `file-type`), decoded and re-encoded via `sharp` to strip EXIF/GPS, stored via `local` or `gridfs`, and served strictly through authorized `GET /api/files/:fileId` streams.
4. **Transactions & Lazy Expiry**: Food Rescue claims run inside `mongoose.startSession()` + `session.withTransaction(...)`, releasing expired claims and atomically decrementing portions before inserting `FoodClaim`.
5. **Auditability**: Role changes, unlocks, worker/vendor/freelancer verifications & suspensions, complaint assignments/overrides, food takedowns, and deletions write immutable `AuditLog` entries.
