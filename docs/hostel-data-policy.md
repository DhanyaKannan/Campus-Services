# Hostel Data & Privacy Policy (DRAFT — For Faculty Guide Review)

> [!NOTE]
> **Status:** Draft for Faculty Guide & Institutional Review. Do not treat as final legal/college policy until approved by the Head of Institution, Chief Warden, and Hostel Office.

## 1. Purpose & Scope
This document describes what personal and operational data Campus Services stores for hostel operations (starting in Sub-Phase H1: Hostel Structure, Warden Scope, and Reliable Complaints), who is authorized to view or modify each field, how long records are retained, and which governance decisions require formal college approval before production deployment.

---

## 2. Personal Data Stored

| Data Category | Fields Stored | Source | Storage & Security Controls |
|---|---|---|---|
| **Student Identity & Account** | Full name, college email, roll number, phone (optional), password hash (`bcrypt`, 12 rounds), email verification status, account status | Student registration + admin actions | Stored in MongoDB (`User`). Password hashes and verification/reset tokens are excluded from API responses (`select: false`). |
| **Hostel Allocation** | Roll number, student name, academic level (`UG` / `PG`), course, hostel type (`boys` / `girls`), assigned block, room number, room type (e.g. `standard`, `pg_laptop`), academic year, active flag, linked `userId` | Official hostel office CSV import or manual admin entry (`HostelAllocation`) | Read-only to students. Only active allocations for the current academic year unlock hostel features. |
| **Warden Scope & Leave** | Warden user ID, assigned blocks, covered levels (`UG` / `PG`), role (`primary` / `backup`), leave window (`onLeaveFrom`, `onLeaveTo`), delegate warden ID | Admin configuration & warden leave toggle (`WardenAssignment`) | Boys and girls hostel scopes, and UG and PG levels, are strictly separated at the query layer. |
| **Hostel Complaints & Photos** | Complaint title, category, priority, description, block, room number, level, hostel type, attached photos (up to 3), status history, SLA timestamps, owner/escalation level, student rating | Filing student + warden/admin actions (`Complaint`, `FileRecord`) | Images are verified via magic bytes, re-encoded with `sharp` to strip EXIF/GPS metadata, stored under random UUID keys, and served only via authenticated, scope-checked `GET /api/files/:fileId`. |
| **Notifications** | Target user ID, type, title, body, reference type/ID, read timestamp | System lifecycle events (`Notification`) | Scoped strictly to `userId === req.user._id`. |
| **Hostel Notices, Reads & Acknowledgements** | Notice content (English & optional Tamil), audience filter, date window, read tracking (`NoticeRead`), explicit acknowledgements (`NoticeAck`) | Admin, scoped Wardens, or permitted Staff (`canPostNotices`) + student read/ack actions | Soft-deleted `Notice` records preserve auditability; `(noticeId, userId)` is unique in `NoticeRead`/`NoticeAck`. |
| **Mess Menus & Meal Ratings** | Daily meal items (`veg` / `non_veg` / `egg`), change audit reasons (`changes[]`), student diet preference (`User.dietPreference`), meal rating (`good` / `ok` / `poor`) + optional comment (`MealRating`) | Assigned Mess Staff / Admin + authenticated hostel students | One rating per `(menuId, meal, studentId)` enforced by partial unique index. Staff and admin dashboards receive anonymous aggregates + comment text without student names or roll numbers. |
| **Hostel Attendance & Geofence Proof** | Session window, hashed/HMAC secret (`codeSecret` never sent to students), attendance status (`present` / `absent` / `on_outpass` / `on_leave`), proof metadata (`insideGeofence`, `distanceMeters`, `accuracyMeters`, `markedAt`, `method`, `onCampusNetwork`), warden override reason | Scoped Warden/Admin opens sessions; Student submits 6-digit rotating code/QR + 1-time geolocation proof after consent | **Raw latitude/longitude coordinates are never persisted or logged.** Location is requested only at the marking moment after explicit user consent. Wrong-code attempts lock after 5 tries. |
| **Hostel Fee Structures & Payment Imports** | Academic year, level, room type, due amounts (`FeeStructure`), payment receipts (`StudentFeeRecord`), CSV import batches (`FeeImportBatch`) | Admin defines `FeeStructure`; Accounts/Admission Office (`office`) & Admin import receipt CSVs | Append-only receipt records (no delete routes on payment records/import batches). Idempotent deduplication by `(rollNumber, academicYear, itemType, receiptNo)`. |
| **Audit Trail** | Actor ID & role, action, target model & ID, before/after snapshots, client IP, UTC timestamp | Admin, warden, and system actions (`AuditLog`) | Append-only and immutable (updates and deletes are blocked at schema middleware level). |

---

## 3. Role-Based Visibility Matrix ("Who Can See What")

| Data Item | Student (Self) | Other Student | Assigned / Delegated Warden (In Scope) | Unassigned / Cross-Scope Warden | Staff | Admin / Maintenance Office |
|---|---|---|---|---|---|---|
| Own profile & linked allocation | Read (block/room read-only) | Hidden | Name, roll number, block, room, level (only for students in scope) | Hidden (`403` / empty) | Hidden | Full read + link/unlink/deactivate |
| Hostel Complaints & Photos | Own complaints & photos only | Hidden (`403`) | Only exact `(block, hostelType, level)` pairs assigned or actively delegated during leave | Hidden (`403` / empty) | Hidden (`403`) | Full oversight across blocks |
| Warden leave & delegate | Hidden | Hidden | Own assignments + delegations received + eligible same-type wardens | Hidden | Hidden | Full CRUD |
| Hostel Notice Read / Ack Data | Own read/ack state | Hidden | Aggregate counts; for `requiresAcknowledgement` notices posted within scope only, pending student list | Hidden (`403`) | Aggregate read counts only (no student names) | Aggregate counts + pending acknowledgement lists |
| Mess Meal Ratings | Own submitted rating per meal | Hidden | Hidden (unless viewing mess menu as non-rater; no identity list) | Hidden | Anonymous count aggregates + comment text (no student names/IDs) | Anonymous count aggregates + comment text (no student names/IDs) |
| CSV Import History & Audit Logs | Hidden | Hidden | Hidden | Hidden | Hidden | Read-only |

**Key Isolation Guarantees:**
- **Boys vs. Girls Isolation:** Boys and girls hostel blocks cannot be combined in a single `WardenAssignment`, and delegates must belong to the same hostel type.
- **UG vs. PG Isolation:** Wardens only see complaints and students matching their exact `(block, level)` pairs.
- **Student Immutability:** Students cannot edit their `hostelBlock`, `roomNumber`, `level`, or `hostelType` via profile updates or complaint submissions.
- **Notice Read & Acknowledgement Rule (Sub-Phase H3):** For normal notices (`requiresAcknowledgement: false`), posters and admins only see aggregate read counts (`readCount`); per-student read lists are never exposed. For notices marked `requiresAcknowledgement: true`, ONLY the posting warden (filtered strictly to their current hostel scope) and `admin` may view the list of targeted students who have not yet acknowledged. Permitted `staff` posters (`canPostNotices: true`) never see individual student acknowledgement lists. Urgent notice email broadcasts enforce `MAX_NOTICE_EMAIL_RECIPIENTS` and an explicit composer recipient-count confirmation step.
- **Mess Rating Anonymity (Sub-Phase H3):** Staff assigned to a mess (`User.messId`) and `admin` see aggregated rating counts (`good` / `ok` / `poor`) and unattributed comment text per meal; student names, emails, and roll numbers are stripped from `GET /api/mess/menus/:id/ratings` responses.
- **Attendance Geolocation Honesty & Controls (Sub-Phase H4):**
  - Browser geolocation is captured strictly once at attendance submission after explicit student consent, used transiently in memory to verify `distanceMeters <= radiusMeters` and `accuracyMeters <= GEOFENCE_MAX_ACCURACY_METERS`, and **raw GPS coordinates are never stored**.
  - **Honest Technical Limitation:** Client-reported browser geolocation (`navigator.geolocation`) **can be spoofed or faked** by technical users or modified browser environments. For this reason, the **30-second rotating HMAC session code displayed physically at the hostel** (combined with campus network IP checking via `CAMPUS_IP_RANGES`) is the primary anti-proxy control, and **random physical spot checks** by wardens are formally recommended.
- **Fee Privacy & Office Role Isolation (Sub-Phase H4):** Accounts/Admission `office` users can preview/import fee payment CSVs and inspect fee ledgers, and are blocked (`403`) from all other modules (complaints, notices, out passes, attendance, directory, food rescue). Wardens see fee payment statuses and unpaid CSV exports strictly within their hostel scope and may trigger a dues reminder Notification at most once per 7 days per student. `security` users have zero access to fee data or attendance records.

---

## 4. Data Retention & Deletion Policy (Proposed Defaults)

1. **Soft Deletion on Business Records:** `User`, `HostelBlock`, `HostelAllocation`, `AllocationImport`, `WardenAssignment`, `HostelSettings`, and `Complaint` use soft deletion (`deletedAt`, `deletedBy`) so historical references remain consistent and accidental deletions are recoverable during audits.
2. **Academic Year Allocations:** Allocations are keyed by `(rollNumber, academicYear)`. Previous academic years should be marked `active: false` at year-end rollover; proposed archive/purge window after graduation: **1–3 years** (pending college approval).
3. **Complaint Records & Photos:**
   - Complaint metadata and status history: proposed retention **2 years** after closure for maintenance quality tracking.
   - Complaint private photos: proposed purge **90–180 days** after complaint closure to minimize storage and privacy exposure (pending college approval).
4. **Notifications:** Proposed auto-expiry/cleanup **90 days** after `readAt` (or **180 days** after creation).
5. **Audit Logs:** Retained as immutable compliance records for at least **1–3 academic years** (never modified or deleted in-app).
6. **Legacy Fields Transition:** Legacy `User.hostelBlock` and `User.hostelBlocks` are retained during Sub-Phase H1 for backward compatibility via `scripts/migrateHostelScope.js` and will be deprecated only after full migration sign-off.

---

## 5. Items Requiring College Approval Before Production Go-Live

The following policy and operational items must be reviewed and signed off by the **Faculty Guide / Hostel Office / College Administration**:

1. **Student Privacy Notice & Consent Language:** Approval of the registration notice informing students that roll numbers and hostel allocation records are synced from the Hostel Office roster.
2. **Official Retention Durations:** Exact retention periods for closed complaint photos, graduated student allocations, and audit logs under institutional/statutory rules.
3. **Hostel SLA Thresholds:** Sign-off on acknowledgment (`ackMinutes`) and resolution (`resolveHours`) targets per priority for both Boys and Girls hostels, plus the **3-day** student confirmation auto-close window and **7-day** stale threshold.
4. **Delegation & Escalation Governance:** Confirmation of who acts as `primary` vs. `backup` warden per `(block, level)` and whether the Maintenance Office (`admin`) acts as final escalation level 2.
5. **CSV Allocation Data Stewardship:** Designation of authorized Hostel Office personnel responsible for preparing, validating, and importing student allocation CSV files at the start of each semester/year.
6. **Future Geofence Use (Deferred):** Confirm whether block coordinates (`geofence` fields stored optionally on `HostelBlock`) will be activated in later attendance sub-phases and what consent/disclosure is required.
7. **Notice Email Limits & Staff Posting Permission:** Confirm `MAX_NOTICE_EMAIL_RECIPIENTS`, SMTP rate-limit thresholds for urgent broadcasts, and the approval workflow for granting `canPostNotices` to hostel/mess staff.
