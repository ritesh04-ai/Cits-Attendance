# Privacy Policy - CITS Attendance

Last updated: 30 December 2026

CITS Attendance ("the app", "we") is a web app used by CITS (Craft Instructor
Training Scheme) trainees and their institute to record and view attendance.
This policy explains what personal data the app collects, why, who processes it
on our behalf, how long it is kept, and how you can delete it.

## What data we collect

**Account and registration details (submitted by you in the registration form):**

- Full name
- Current address and permanent address
- CITS registration number
- Mobile number
- Email address
- Trade and gender
- Institute name, institute city / address
- Password, stored only as a salted PBKDF2 hash (we never store the plain password)

**Attendance data:**

- Trainee name, roll / CITS number, trade / batch, email and mobile linked to your trainee record
- Attendance rows you save: date, in-time, out-time, status (present / absent / leave / half day), leave days, source and note
- Session archive rows and archived backup copies created by the admin

**Files you upload for attendance:**

- `PDF`, `CSV`, `XML`, `TXT`, `XLSX` / `XLS` and images (`PNG`, `JPG`, etc.) are read **inside your browser** using Tesseract.js, pdf.js and SheetJS.
- The file itself is **not uploaded or stored** on the server. Only the parsed rows (date, in-time, out-time, status) are sent to the server when you press Save.

**Other data:**

- Holiday dates and names published by the institute
- Sign-in records: users table entry (email, name, photo URL if you sign in with Google, admin flag, last seen)
- Server-side session records: random session ID, email, creation time, expiry time, revocation time
- Security and audit log: time, actor email or label, action, target, short metadata, IP address
- Rate-limit counters and login lockout counters (IP / account key, hash or count)
- Email OTP / verification link records (hashed OTP or token, expiry), kept only until used or expired

## How the data is used

- To create and approve your account and verify your mobile number and email
- To sign you in (password, mobile OTP, Google sign-in, email verification link) and to keep your session secure
- To show your attendance, present / absent counts, leave balance and attendance percentage
- To let the institute admin view, verify, correct or remove attendance and registration records
- To send you transactional emails (verification link, password reset OTP) and to notify the admin of major events
- To protect the service against abuse (rate limiting, brute-force lockouts, security audit log)

We do **not** use your data for advertising, profiling, or sale.

## Third-party services

The app uses these service providers / public resources. They receive only the
data needed for their function (and, like any web request, technical data such
as your IP address and browser details):

| Service | Purpose | Data involved |
| --- | --- | --- |
| Cloudflare Workers and D1 | Hosts the API and the database (data storage) | All data listed above, plus standard request logs |
| Cloudflare Turnstile | CAPTCHA / "human verification" on registration, sign-in and password reset to block bots | Technical data only (IP address, browser details) used for bot detection; no account data is sent to Turnstile |
| Brevo | Sends transactional emails | Recipient email address, name, email content (OTP, verification link, admin notifications) |
| Google Firebase Authentication | Google sign-in and mobile OTP for sign-in / registration | Google account email, name, photo URL, Firebase user ID; mobile number and OTP for phone verification |
| GitHub Pages | Hosts the static web pages | Standard web request logs (IP, browser, time) |
| SheetJS CDN (`cdn.sheetjs.com`) | Downloads the spreadsheet reader library | Standard web request logs (IP, browser) |
| jsDelivr / unpkg | Downloads the Tesseract.js OCR library and language data | Standard web request logs (IP, browser) |

The app does not embed analytics, advertising pixels, session recording or
social media trackers. We removed Google Fonts; fonts are system fonts.

## Cookies, local storage and session storage

- The app does **not** set cookies.
- `sessionStorage` keeps your sign-in token for the current browser tab so you
  stay signed in while you use the app. It is cleared when you sign out or
  close the tab.
- `localStorage` keeps only non-sensitive preferences (theme, install prompt
  flag, and an editable server / Firebase configuration if you open settings).
- If you install the app, its service worker is network-only and does not
  cache private pages.

## How long data is kept

- **Registration, trainee record and attendance:** kept while your account is
  active, until you delete your account or the institute admin removes it.
- **Archives:** when a session is archived, its attendance and registration
  rows are moved to archive tables and a backup snapshot is created; these
  stay until the admin removes them or your account is deleted (your rows are
  also removed from archive backups).
- **Admin "remove" action:** sets the registration status to `deleted` and
  keeps a copy in `deleted_registrations` for history / restore. The copy
  remains until the admin permanently removes it or you delete your account.
- **Audit log:** kept for 90 days or the latest 5,000 entries, whichever is
  smaller. Older entries are pruned automatically.
- **Sessions, OTPs, verification links and rate-limit counters:** expire
  automatically (password sessions 24 hours; admin browser sessions 12 hours;
  OTP 10 minutes; verification link 30 minutes).
- **Deleted accounts:** your registration, trainee record, attendance,
  archive rows, OTP / link rows, sessions, counters and backup copies are
  permanently deleted as described below. Audit log rows that named your
  email have the target replaced with `deleted-account` (action, time and IP
  remain for security), and a one-way revocation marker keyed by your email
  is kept so old sign-in tokens stop working.

## Deleting your account and data

You can delete your account and data yourself from the trainee dashboard:

1. Sign in to your dashboard.
2. Scroll down and press **Delete my account & data**.
3. Type `DELETE` to confirm, then re-authenticate (enter your password if you
   signed in with a password, or confirm again with Google in the popup).
4. The server deletes your registration, trainee record, attendance, archive
   rows, OTP / link rows, sessions and related counters, removes your rows
   from archive backup snapshots, and notifies the admin by email.

This action is permanent and cannot be undone. You can also delete individual
attendance months from the dashboard, or contact the admin / privacy contact
below to request deletion or correction of your data. If you use only the
sign-in-with-Google dashboard and cannot use the button, email us from your
registered address.

## Security

- Passwords are stored as salted PBKDF2 hashes.
- Sessions can be revoked server-side on sign-out and expire automatically.
- Sign-in attempts are rate-limited and accounts lock temporarily after
  repeated wrong passwords; admin and security events are written to an audit
  log.
- Data is sent over HTTPS.

No method of transmission or storage is fully secure. Do not reuse your
institute password here, and report any suspected issue to the contact below.

## Children and under-18 trainees

CITS trainees may include people under 18. This app is not directed at children
under 13, and we do not knowingly collect personal data from a child without
appropriate consent.

If a trainee is under 18:

- A parent or legal guardian must consent to the trainee's registration and to
  the processing of their personal data (name, contact details, attendance
  records) as described in this policy. India's Digital Personal Data Protection
  Act, 2023 (DPDP Act) requires verifiable parental consent for processing a
  child's personal data as its rules phase in; similar laws (such as COPPA in
  the US) apply where relevant.
- That consent must be obtained by the trainee's institute (NSTI / training
  centre) **before** the registration is approved. The admin reviews and
  approves each registration and is responsible for confirming that guardian
  consent is in place for any under-18 trainee.
- We collect only the data needed to record attendance and verify identity, and
  we do not use it for advertising, profiling, or sale.

A parent or guardian may contact us (see Contact below) at any time to review,
correct, or request deletion of an under-18 trainee's data.

## Changes to this policy

We may update this policy as the app changes. The "Last updated" date at the
top will change and material changes will be noted on this page.

## Contact

For any question about this policy, your data, or to request correction or
deletion, contact:

Ritesh Sayam - **riteshsayam2004@gmail.com**
