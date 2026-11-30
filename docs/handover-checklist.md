# Campus Services — College Handover Checklist

Complete every item below before transferring ownership to the college administration / incoming student maintainers.

## 1. Account & Infrastructure Ownership
- [ ] **GitHub Organization**: Transfer repository ownership to an official college GitHub Organization (`college-tech` / `campus-it`) with branch protection enabled on `main` and at least two faculty/staff owners.
- [ ] **MongoDB Atlas**: Transfer Atlas Organization/Project ownership to an official college admin email; confirm automated backups are enabled and a limited-privilege DB user is used in production.
- [ ] **API & Static Hosting (Render / Railway / Cloudflare / Netlify)**: Move billing and project ownership to the college institutional account.
- [ ] **Email / SMTP Account**: Verify institutional SMTP credentials (or dedicated transactional mail account) belong to college IT.

## 2. Domain, SSL & Mobile Readiness Notes
- [ ] **Domain & DNS**: Confirm college subdomain records (`services.<college>.edu` and `api.services.<college>.edu`) are managed under college DNS with valid HTTPS certificates.
- [ ] **Play Store / App Store Notes (Future Mobile Phase)**: When packaging the React Native app later, register the Google Play Console / Apple Developer accounts under the institution's legal entity (not a graduating student's personal account).

## 3. Renewals & Operational Calendar
- [ ] Record annual renewal dates in the college IT calendar for:
  - Domain & TLS certificates
  - Hosting / MongoDB Atlas billing
  - Dependabot security PR review (monthly)
- [ ] Verify `/api/health` uptime monitor alerts go to a shared institutional distribution list.

## 4. Backup & Recovery Verification
- [ ] Perform one test restore of a MongoDB Atlas snapshot into a staging cluster and verify collections (`users`, `complaints`, `foodposts`, `auditlogs`, `uploads.files`) are intact.

## 5. Knowledge Transfer & Training
- [ ] Conduct a live walkthrough of [setup-guide.md](setup-guide.md), [deployment.md](deployment.md), and [admin-guide.md](admin-guide.md).
- [ ] **At least 2 junior maintainers trained** on bootstrapping admin, deploying updates, reading Audit Logs, and running `npm test`.
- [ ] **Maintenance Office staff trained** on verifying workers/vendors, managing complaints, unlocking accounts, and performing Food Rescue takedowns.
