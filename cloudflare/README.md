# CITS Attendance - Cloudflare Worker + D1 (normalized)

Server jo kabhi nahi sota. Data D1 (SQLite) me, 7 tables me.

## 1. Install wrangler

```bash
npm install -g wrangler
wrangler login
```

## 2. Create the D1 database

```bash
wrangler d1 create cits-attendance-db
```

Output ka `database_id` copy karke `wrangler.toml` me paste karo.

## 3. Create the tables

```bash
wrangler d1 execute cits-attendance-db --remote --file=schema.sql
```

Verify:

```bash
wrangler d1 execute cits-attendance-db --remote --command "SELECT name FROM sqlite_master WHERE type='table'"
```

7 tables dikhni chahiye: trainees, attendance, registrations, holidays, users, otp, links (+ kv legacy).

## 4. Secrets

```bash
wrangler secret put APP_TOKEN
wrangler secret put ADMIN_EMAILS
wrangler secret put FIREBASE_API_KEY
wrangler secret put FIREBASE_PROJECT_ID
wrangler secret put BREVO_API_KEY
wrangler secret put MAIL_FROM
wrangler secret put SITE_URL
```

| Secret | Value |
|---|---|
| APP_TOKEN | apna strong admin token (dashboard me yahi daalna) |
| ADMIN_EMAILS | admin ka email, comma se alag |
| FIREBASE_API_KEY | Firebase console -> Project settings -> Web app -> apiKey |
| FIREBASE_PROJECT_ID | cits-attendance |
| BREVO_API_KEY | Brevo -> SMTP & API -> API Keys -> v3 key (`xkeysib-...`) |
| MAIL_FROM | Brevo me verified sender email |
| SITE_URL | https://ritesh04-ai.github.io/Cits-Attendance |
| ADMIN_PATH | Admin panel ka secret URL slug: `/admin/<ADMIN_PATH>/` (24+ random chars; set na ho to admin UI 404) |
| TURNSTILE_SECRET | Cloudflare Turnstile secret key (set hone par register/login/reset par CAPTCHA enforce) |

> Note: `FIREBASE_API_KEY` Firebase ki public client key hai (secret nahi).
> Isliye yahan asli value nahi likhi — Cloudflare dashboard me daalo.
> `APP_TOKEN` aur `BREVO_API_KEY` ko sirf Cloudflare secret me rakho, repo me kabhi nahi.

## 5. Deploy

```bash
wrangler deploy
```

URL: `https://cits-attendance.<name>.workers.dev`

## 6. Point site + app to the Worker

- Website -> Server settings -> Server URL = Worker URL
- App -> Settings -> Server URL = Worker URL

## 7. Purana data migrate karna (agar Render par data tha)

Render se `data.json` download karo, phir:

```bash
wrangler d1 execute cits-attendance-db --remote --command "INSERT OR REPLACE INTO kv (key, value) VALUES ('data', '<json-here>')"
curl -X POST https://<worker-url>/api/migrate -H "X-Auth-Token: cits-secret-2026-xyz"
```

## Tables

| Table | Columns |
|---|---|
| trainees | id, name, roll, batch, email, mobile, total_leave, active |
| attendance | id, trainee_id, date, in_time, out_time, status, leave_days, source, note |
| registrations | email, name, address, cits_no, mobile, trade, gender, institute, institute_city, status, email_verified, mobile_verified, via |
| holidays | date, name |
| users | email, name, photo_url, is_admin, last_seen |
| otp | email, otp, expires_at, payload |
| links | token, email, expires_at |

## Indexes (speed ke liye)

- `attendance(trainee_id, date)` - monthly report fast
- `attendance(date)` - today's list
- `registrations(status)`, `registrations(mobile)`
- `trainees(email)`, `trainees(mobile)`

## Endpoints

| Method | Path | Auth |
|---|---|---|
| GET | / | none |
| GET | /admin/&lt;ADMIN_PATH&gt;/ | secret path only (else 404) |
| GET | /api/holidays | none |
| POST | /api/register | none (Firebase idToken) |
| POST | /api/register/verify-email | none |
| POST | /api/register/send-link | none |
| POST | /api/register/verify-link | none |
| POST | /api/web-login | none (Firebase idToken) |
| POST | /api/web-attendance | none |
| GET | /api/registrations | X-Auth-Token |
| POST | /api/registrations/approve | X-Auth-Token |
| POST | /api/registrations/create | X-Auth-Token |
| POST | /api/sync | X-Auth-Token |
| GET | /api/summary | X-Auth-Token |
| GET | /api/today | X-Auth-Token |
| POST | /api/holidays | X-Auth-Token |
| DELETE | /api/holidays?date= | X-Auth-Token |
| POST | /api/migrate | X-Auth-Token |
