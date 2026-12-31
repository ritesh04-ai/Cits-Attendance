# CITS Attendance

Attendance portal for CITS trainees at NSTI institutes — website, trainee app, admin app and a serverless backend.

Trainees register once, verify their email (and optionally mobile) with OTP, wait for admin approval, then sign in to see attendance percentage, leave balance and a month-wise sheet. Admins monitor registrations, logins and attendance from a separate app.

---

## Links

| What | URL |
|---|---|
| Website | https://ritesh04-ai.github.io/Cits-Attendance/ |
| Trainee app | https://ritesh04-ai.github.io/Cits-Attendance/app.html |
| Admin app | `https://citsattendance2.riteshsayam2004.workers.dev/admin/<ADMIN_PATH>/` (Worker secret path only; not on GitHub Pages) |
| Backend API | https://citsattendance2.riteshsayam2004.workers.dev |
| Health check | https://citsattendance2.riteshsayam2004.workers.dev/api/diag |

---

## Architecture

```
Browser / PWA
      |
      |  HTTPS (JSON)
      v
Cloudflare Worker  ---->  Cloudflare D1 (SQLite)
      |                        registrations, trainees,
      |                        attendance, holidays,
      |                        users, otp, links, kv,
      |                        sessions, archive_backups,
      |                        archive_attendance,
      |                        archive_registrations,
      |                        deleted_registrations
      |
      +--> Firebase Auth   (phone OTP / Google sign-in)
      +--> Brevo           (email OTP, alerts)
```

| Layer | Technology | Cost |
|---|---|---|
| Frontend | HTML + CSS + JavaScript, hosted on GitHub Pages | Free |
| Backend | Cloudflare Workers (serverless, edge) | Free tier |
| Database | Cloudflare D1 (SQLite) | Free tier, 5 GB |
| Phone OTP | Firebase Authentication | 10 SMS/day free, then ~₹1–2 per SMS |
| Email OTP | Brevo | Free, 300 emails/day |
| Deploy | Cloudflare Workers Builds (Git-connected) | Free |

No server to maintain. Cloudflare absorbs traffic spikes and DDoS.

---

## Features

### Trainee

- Registration: name, CITS registration number, trade, institute, gender, current and permanent address, mobile, email
- Email OTP verification; optional mobile OTP verification controlled by the admin setting (`mobileOtpRequired`)
- 8+ character password with capital, small letter, number and symbol
- New registrations stay `pending` until an admin approves them
- Sign in with email/mobile and password, or Google sign-in
- Forgot password reset through mobile OTP or email OTP
- Dashboard: total present, total absent, leave used, leave remaining, attendance %, working days
- 80% attendance bar with how many days more are needed
- Leave block: total, used, remaining, and how many more days can be taken
- Month-wise sheet: date, in/out location, in time, out time, stay (Hrs), status
- Saturday, Sunday and holidays are listed too, labelled WEEKEND / HOLIDAY with the holiday name
- Attendance upload from a screenshot (OCR in the browser), CSV, XML or TXT — with a preview before saving
- Uploaded rows are saved as `trainee_pending` for admin verification; only pending rows can be deleted by the trainee
- Save and Delete buttons for the selected month

### Admin

- Admin app with token sign in, served only by the Worker at the secret path `/admin/<ADMIN_PATH>/` (`ADMIN_PATH` is a Worker secret; without it the admin UI returns 404)
- `/admin`, `/admin.html` and wrong secret paths return plain 404; the admin page is not in `docs/` and not on GitHub Pages
- Cards: registrations, approved, pending, trainees, logged in users, attendance rows
- Recent logins with time, recent registrations with status, count by institute
- Worker root URL (`/`) is just a public landing page linking to the website (no admin link)
- Registrations list with approve/reject/remove, holidays management, attendance summary
- Settings: mobile OTP requirement, holidays-as-absent mode, image OCR upload toggle

---

## Session automation

The session is stored in the database, not hardcoded.

| Field | Value |
|---|---|
| Session code | `2026-27` |
| Start | 17 August 2026 |
| End | 31 May 2027 |
| Archive after | 31 July 2027 |

**Working days, 80% target and leave allowance are calculated** from the session dates minus holidays:

| Item | Calculation | Result |
|---|---|---|
| Working days | Mon–Fri minus holidays | 191 |
| Present needed for 80% | ceil(191 × 0.8) | 153 |
| Leave allowed | floor(191 × 0.2) | 38 |

### Daily cron (3:00 AM IST)

1. If today is past the archive date, archives the active session:
   - counts the rows
   - persists a JSON backup in `archive_backups` first — if the backup fails, nothing is archived
   - copies rows to `archive_attendance` and `archive_registrations` with a unique per-run `archived_at` marker
   - runs the copy, conditional delete and session close in one atomic D1 batch
   - verifies the copy count for that marker; **nothing is deleted if the copy is short**
   - deactivates the session and emails the admin with the backup ID
2. Checks the DGT and NIMI pages for the next session code — emails the admin if found (at most once per day)

If the session is archived, the active-session lookup returns no session instead of falling back to the default dates.

### Starting a new session

After the DGT notice, one call:

```http
POST /api/admin/session
X-Auth-Token: <admin token>
Content-Type: application/json

{
  "code": "2027-28",
  "start": "2027-08-16",
  "end": "2028-05-31",
  "archiveAfter": "2028-07-31"
}
```

Calendar, 80% target and leave allowance adjust automatically.

---

## API

`session` means either the HMAC session token returned by `/api/password-login` or a Firebase ID token (`idToken`), depending on the endpoint. Admin routes require the `X-Auth-Token` header.

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/diag` | — | Version and config-ok flag |
| GET | `/api/config` | — | Public settings and active session code |
| GET | `/api/public-stats` | — | Public trainee/attendance counts |
| GET | `/api/holidays` | — | Holiday list |
| GET | `/api/today` | token | Today's attendance |
| GET | `/api/summary?month=YYYY-MM` | token | Monthly summary |
| POST | `/api/register` | — | Start registration and send email OTP |
| POST | `/api/register/verify-email` | — | Verify email OTP and create pending registration |
| POST | `/api/register/send-link` | — | Send email verification link |
| POST | `/api/register/verify-link` | — | Verify link and create pending registration |
| POST | `/api/password-login` | — | Email/mobile + password sign in |
| POST | `/api/password-reset` | — | Reset through mobile OTP |
| POST | `/api/password-reset/email-otp` | — | Send password reset email OTP |
| POST | `/api/password-reset/email-verify` | — | Verify email OTP and set new password |
| POST | `/api/web-login` | Firebase | Google sign-in session/bootstrap |
| POST | `/api/web-attendance` | Firebase | Attendance view for web/app |
| POST | `/api/me` | session | Trainee dashboard |
| POST | `/api/my-history` | session | Archived session history |
| POST | `/api/my-attendance/save` | session | Save pending attendance rows |
| POST | `/api/my-attendance/delete` | session | Delete pending rows for a month |
| GET | `/api/admin/stats` | admin token | Monitoring counts |
| GET | `/api/admin/diag` | admin token | Detailed config/version diagnostics |
| GET | `/api/registrations` | admin token | Registration list |
| POST | `/api/registrations/approve` | admin token | Approve or reject a registration |
| POST | `/api/registrations/delete` | admin token | Backup and deactivate a registration |
| POST | `/api/registrations/create` | admin token | Create/approve a registration |
| GET | `/api/admin/deleted` | admin token | List deactivated registrations |
| POST | `/api/admin/restore` | admin token | Restore a deactivated registration |
| GET | `/api/admin/sessions` | admin token | Session list |
| POST | `/api/admin/session` | admin token | Create/activate a session |
| POST | `/api/admin/archive` | admin token | Archive (supports `"dryRun": true`) |
| GET | `/api/admin/backup` | admin token | Redacted JSON backup of five tables |
| GET | `/api/admin/setting` | admin token | Read settings |
| POST | `/api/admin/setting` | admin token | Update settings |
| GET | `/api/admin/dgt-check` | admin token | Run the DGT check now |
| POST | `/api/admin/import-attendance` | admin token | Import attendance rows |
| POST | `/api/holidays` | admin token | Add a holiday |
| DELETE | `/api/holidays?date=YYYY-MM-DD` | admin token | Delete a holiday |
| POST | `/api/sync` | admin token | Sync app data |
| POST | `/api/migrate` | admin token | Legacy data migration |

---

## Security

| Area | Implementation |
|---|---|
| Passwords | PBKDF2-SHA256 salted hash, 100,000 iterations (Workers WebCrypto max); legacy hashes auto-upgrade on login |
| SQL injection | All queries parameterized; admin restore/backup use explicit column whitelists |
| XSS | Output escaped, security headers, Content-Security-Policy on every page; event delegation instead of inline handlers |
| Session | HMAC-signed session token (7-day expiry) with session-version invalidation; stored in `sessionStorage` |
| Session secret | `SESSION_SECRET` is mandatory (32+ characters) and must differ from `APP_TOKEN`; misconfiguration fails closed with 503 |
| OTP storage | OTPs stored as HMAC-SHA256 hashes using `OTP_PEPPER` (16+ chars) or domain-separated `SESSION_SECRET`; no plaintext fallback |
| Login brute force | 5 failures → 15 minute lock per canonical account key; same 401 for missing account and wrong password |
| Rate limits | D1-backed sliding windows on register, OTP, login, reset, dashboard, upload, import, admin and failed admin-token attempts |
| Admin token | Constant-time compare; failed attempts limited to 10 per 15 minutes per IP; valid token clears the counter |
| Admin page | Served only by the Worker at `/admin/<ADMIN_PATH>/` (secret env value, timing-safe path compare); `/admin`, `/admin.html` and wrong paths return plain 404 without touching admin auth counters; `X-Robots-Tag: noindex, nofollow, noarchive`; not in `docs/` |
| CORS | Per-request allowlist from `SITE_URL` origin + default GitHub Pages origin; localhost only when `ALLOW_LOCALHOST=true` |
| Headers | `X-Frame-Options: DENY`, `nosniff`, HSTS, `no-referrer`, Permissions-Policy, `no-store` |
| CSP | Admin UI is served by the Worker with a strict header CSP; `docs/app.html` and `docs/index.html` use external CSS/JS with no inline scripts or inline handlers |
| Admin audit | Every admin mutation (approve/reject/delete/restore/import/archive/settings/session/holidays/migrate) recorded in `admin_audit` with actor, IP, target and detail; viewable in admin dashboard |
| Input limits | Request body capped at 256 KB; free-text fields capped server-side (name 120, address 500, email 254, holiday name 200, etc.) |
| Backup privacy | `/api/admin/backup` excludes password hashes/salts and addresses, masks mobile numbers |
| Privacy | Screenshots never leave the device — OCR runs in the browser; only parsed rows are sent |
| Trainee isolation | A trainee can only read their own record |

**CSP note:** static GitHub Pages cannot inject a per-request nonce or HTTP security headers. `docs/app.html` and `docs/index.html` therefore use external CSS/JS files and event delegation instead of inline scripts/handlers. `script-src` has no `'unsafe-inline'`. `docs/index.html` keeps `style-src 'unsafe-inline'` only because many elements use inline `style="..."` attributes. Tesseract.js CDN script is pinned to `5.0.5` with a SHA-384 `integrity` hash. The admin UI is served by the Worker (`cloudflare/admin-ui.js`) with a strict header CSP.

**Note:** the Firebase web API key is a public client key. Restrict it in Google Cloud Console to the site's HTTP referrers, and set a billing budget alert.

---

## Deploy

### Website

1. GitHub → `docs` folder → **Add file → Upload files**
2. Commit — GitHub Pages publishes in 1–2 minutes
3. Include the external assets: `app.css`, `app.js`, `index.css`, `index.js`, `turnstile.js` (admin UI is served by the Worker, not from `docs/`)

### Worker (Cloudflare Workers Builds)

1. Worker `citsattendance2` is Git-connected to `ritesh04-ai/Cits-Attendance`, branch `main`.
2. Build configuration:
   - Root directory: `cloudflare`
   - Build command: none
   - Deploy command: `npx wrangler deploy`
   - Watch paths: `cloudflare/**` (recommended)
3. Push to `main` → Cloudflare builds and deploys automatically. Check `/api/diag` for the version string and `ok: true`.
4. Cloudflare Workers Builds is the single deploy path — no GitHub Actions workflow is used.

### Secrets (Cloudflare dashboard only — never in the repo)

| Secret | Purpose |
|---|---|
| `APP_TOKEN` | Admin token (required) |
| `ADMIN_PATH` | Secret URL slug for the admin panel: `/admin/<ADMIN_PATH>/` (use 24+ random chars; admin UI returns 404 if unset) |
| `TURNSTILE_SECRET` | Cloudflare Turnstile secret key; when set, CAPTCHA is enforced on register / login / reset |
| `SESSION_SECRET` | HMAC session signing key, 32+ chars, different from `APP_TOKEN` (required) |
| `OTP_PEPPER` | Dedicated HMAC pepper for OTP hashes, 16+ chars (optional; falls back to domain-separated `SESSION_SECRET`) |
| `ADMIN_EMAILS` | Admin email(s), comma separated |
| `FIREBASE_PROJECT_ID` | Firebase project |
| `BREVO_API_KEY` | Email OTP and alerts |
| `MAIL_FROM` | Verified sender |
| `SITE_URL` | Site URL for CORS allowlist |

Optional vars: `ALLOW_LOCALHOST=true` (local development only; keep unset/false in production), `NEXT_SESSION_CODE`, `MAIL_NAME`.

`wrangler.toml` keeps `keep_vars = true` so dashboard variables survive a deploy.

---

## Database

| Table | Holds |
|---|---|
| `registrations` | Registration form data, password hash/salt, verification flags and status |
| `trainees` | Active trainee records |
| `attendance` | Date, in, out, status and source (`manual`, `admin-import`, `trainee_pending`, etc.) per trainee |
| `holidays` | CNDGT holiday list |
| `users` | Login records with last seen |
| `otp` | Hashed OTPs with expiry and pending registration payload |
| `links` | Email verification link tokens |
| `kv` | Rate limits, brute-force counters, flags, session versions, settings |
| `sessions` | Session code, dates, archive date, active flag and archived timestamp |
| `archive_backups` | Persistent JSON archive backups with unique marker IDs |
| `archive_attendance` | Archived attendance |
| `archive_registrations` | Archived registrations |
| `deleted_registrations` | Backup of deactivated registrations for restore |
| `admin_audit` | Admin action audit trail (time, actor, action, target, detail, IP) |

Runtime `ensureSessionTables()` creates missing session/archive tables automatically. `cloudflare/schema.sql` documents the full normalized schema.

Backup: Cloudflare → D1 → `cits-attendance-db` → Console → export CSV, or `GET /api/admin/backup`.

---

## Repository layout

```
docs/            website, trainee app, PWA manifests, icons, external CSS/JS (no admin page)
cloudflare/      worker.js, admin-ui.js (Worker-only admin UI), wrangler.toml, schema.sql
app/             Android app source (Kotlin, Compose)
server/          legacy Node server
```

---

## Local checks

```bash
node --check cloudflare/worker.js
node --check cloudflare/admin-ui.js
node --check docs/app.js
node --check docs/index.js
```

Open `docs/index.html` in a browser for the site; it talks to the deployed worker.
