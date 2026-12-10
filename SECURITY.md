# Security policy

## What this project stores

- Trainee names, CITS numbers, mobile numbers, emails, trades, institutes
- Attendance records (in / out time, status, leave)
- Account passwords as **salt + SHA-256 hash** (never plain text)

## Where the data lives

| Part | Where |
|---|---|
| Website | GitHub Pages (static files only, no data) |
| API + database | Cloudflare Worker + D1 |
| Auth | Firebase (Google sign-in, mobile OTP) |
| Email OTP | Brevo (HTTP API) |

## Secrets

Never commit these. They live only in Cloudflare Worker variables/secrets:

- `APP_TOKEN` - admin dashboard token
- `ADMIN_EMAILS` - admin email list
- `FIREBASE_API_KEY` - Firebase web API key
- `FIREBASE_PROJECT_ID`
- `BREVO_API_KEY` - email API key
- `MAIL_FROM` - verified sender
- `SITE_URL`

Android signing keys stay outside the repository (`upload-keystore.jks`, `keystore-base64.txt`).

## Firebase / Google API keys

The Firebase web API key is a **public client key** by design - it is shipped inside
the website and the Android app. It is not a server secret.

Protection comes from restrictions, not secrecy:

1. Google Cloud Console -> APIs & Services -> Credentials
2. Browser key -> Application restrictions -> **HTTP referrers**
   - `https://ritesh04-ai.github.io/*`
   - `https://cits-attendance.firebaseapp.com/*`
3. Android key -> Application restrictions -> **Android apps**
   - package `com.cits.attendance` + the release SHA-1
4. API restrictions -> allow only **Identity Toolkit API** and **Token Service API**

## Reporting

If you find a problem, contact the repository owner directly.
