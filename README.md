# CITS Attendance

Attendance portal for CITS trainees at NSTI institutes — website, trainee app, admin app and a serverless backend.

Trainees register once, verify mobile and email with OTP, then sign in to see attendance percentage, leave balance and a month-wise sheet. Admins monitor registrations, logins and attendance from a separate app.

---

## Links

| What | URL |
|---|---|
| Website | https://ritesh04-ai.github.io/Cits-Attendance/ |
| Trainee app | https://ritesh04-ai.github.io/Cits-Attendance/app.html |
| Admin app | https://ritesh04-ai.github.io/Cits-Attendance/admin.html |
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
      |                        users, kv, sessions,
      |                        archive_attendance,
      |                        archive_registrations
      |
      +--> Firebase Auth   (phone OTP)
      +--> Brevo           (email OTP, alerts)
```

| Layer | Technology | Cost |
|---|---|---|
| Frontend | HTML + CSS + JavaScript, hosted on GitHub Pages | Free |
| Backend | Cloudflare Workers (serverless, edge) | Free tier |
| Database | Cloudflare D1 (SQLite) | Free tier, 5 GB |
| Phone OTP | Firebase Authentication | 10 SMS/day free, then ~₹1–2 per SMS |
| Email OTP | Brevo | Free, 300 emails/day |
| Deploy | GitHub Actions | Free |

No server to maintain. Cloudflare absorbs traffic spikes and DDoS.

---

## Features

### Trainee

- Registration: name, CITS registration number, trade, institute, gender, current and permanent address, mobile, email
- Mobile OTP and email OTP verification — both must match the person registering
- 8+ character password with capital, small letter, number and symbol
- Sign in with email/mobile and password, or mobile OTP
- Captcha before mobile OTP (letters, numbers and symbols)
- Forgot password reset through mobile OTP
- Dashboard: total present, total absent, leave used, leave remaining, attendance %, working days
- 80% attendance bar with how many days more are needed
- Leave block: total, used, remaining, and how many more days can be taken
- Month-wise sheet: date, in/out location, in time, out time, stay (Hrs), status
- Saturday, Sunday and holidays are listed too, labelled WEEKEND / HOLIDAY with the holiday name
- Attendance upload from a screenshot (OCR in the browser), CSV, XML or TXT — with a preview before saving
- Save and Delete buttons for the selected month

### Admin

- Admin app with token sign in
- Cards: registrations, approved, pending, trainees, logged in users, attendance rows
- Recent logins with time, recent registrations with status, count by institute
- Admin dashboard served by the worker at its root URL
- Registrations list with remove, holidays management, attendance summary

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

1. Checks the DGT and NIMI pages for the next session code — emails the admin if found
2. If today is past the archive date, archives the session:
   - counts the rows
   - builds a JSON backup
   - copies to `archive_attendance` and `archive_registrations`
   - verifies the copy; **nothing is deleted if the copy is short**
   - deletes the session's attendance rows
   - deactivates trainees
   - emails the admin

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

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/api/diag` | — | Version and configuration check |
| POST | `/api/register` | — | Create a registration |
| POST | `/api/otp/send` | — | Send OTP (mobile or email) |
| POST | `/api/otp/verify` | — | Verify OTP, auto-approve |
| POST | `/api/password-login` | — | Email/mobile + password |
| POST | `/api/password-reset` | — | Reset through mobile OTP |
| POST | `/api/me` | session | Trainee dashboard |
| POST | `/api/my-attendance/save` | session | Save attendance rows |
| POST | `/api/my-attendance/delete` | session | Delete a month's rows |
| GET | `/api/holidays` | — | Holiday list |
| GET | `/api/admin/stats` | token | Monitoring counts |
| GET | `/api/admin/registrations` | token | Registration list |
| GET | `/api/admin/sessions` | token | Session list |
| POST | `/api/admin/session` | token | Create/activate a session |
| POST | `/api/admin/archive` | token | Archive (supports `"dryRun": true`) |
| GET | `/api/admin/backup` | token | JSON backup of five tables |
| GET | `/api/admin/dgt-check` | token | Run the DGT check now |

---

## Security

| Area | Implementation |
|---|---|
| Passwords | PBKDF2 salted hash, 10,000 iterations |
| SQL injection | All queries parameterized |
| XSS | Output escaped, Content-Security-Policy on every page |
| Session | HMAC signed token, stored in sessionStorage |
| Login brute force | 5 failures → 15 minute lock per account |
| Rate limits | Register 8/10 min, login 12/10 min, reset 8/15 min, admin 10/15 min |
| Admin token | Constant-time compare, brute-force lockout |
| CORS | Only the site origin |
| Headers | `X-Frame-Options: DENY`, `nosniff`, HSTS, `no-store`, referrer policy |
| Privacy | Screenshots never leave the device — OCR runs in the browser; only parsed rows are sent |
| Trainee isolation | A trainee can only read their own record |

**Note:** the Firebase web API key is a public client key. Restrict it in Google Cloud Console to the site's HTTP referrers, and set a billing budget alert.

---

## Deploy

### Website

1. GitHub → `docs` folder → **Add file → Upload files**
2. Commit — GitHub Pages publishes in 1–2 minutes

### Worker

1. GitHub → `cloudflare` folder → upload `worker.js` and `wrangler.toml`
2. `.github/workflows/deploy-worker.yml` deploys automatically
3. Check `/api/diag` for the new version string

### Secrets (Cloudflare dashboard only — never in the repo)

| Secret | Purpose |
|---|---|
| `APP_TOKEN` | Admin token |
| `ADMIN_EMAILS` | Admin email(s), comma separated |
| `FIREBASE_PROJECT_ID` | Firebase project |
| `BREVO_API_KEY` | Email OTP and alerts |
| `MAIL_FROM` | Verified sender |
| `SITE_URL` | Site URL for CORS |

`wrangler.toml` keeps `keep_vars = true` so dashboard variables survive a deploy.

---

## Database

| Table | Holds |
|---|---|
| `registrations` | Registration form data and status |
| `trainees` | Active trainee records |
| `attendance` | Date, in, out, status per trainee |
| `holidays` | CNDGT holiday list |
| `users` | Login records with last seen |
| `kv` | Rate limits, brute-force counters, flags |
| `sessions` | Session code, dates, archive date, active flag |
| `archive_attendance` | Archived attendance |
| `archive_registrations` | Archived registrations |

Backup: Cloudflare → D1 → `cits-attendance-db` → Console → export CSV, or `GET /api/admin/backup`.

---

## Repository layout

```
docs/            website, trainee app, admin app, PWA manifests, icons
cloudflare/      worker.js, wrangler.toml
.github/         GitHub Actions workflows
app/             Android app source (Kotlin, Compose)
server/          legacy Node server
```

---

## Local checks

```bash
node --check cloudflare/worker.js
```

Open `docs/index.html` in a browser for the site; it talks to the deployed worker.
