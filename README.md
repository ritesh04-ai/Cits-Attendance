# CITS Attendance

CITS trainees ki attendance track karne wala Android app + sync server.
Google se login, screenshot se auto attendance (OCR), in/out time, present/absent,
leave balance, 5-din ka hafta aur CNDGT holidays.

## Kya-kya hai

| Feature | Detail |
|---|---|
| Google login | Credential Manager se Google Sign-In; sirf sign-in ke baad app khulta hai |
| Admin role | Admin email(s) ko poora access; baaki users sirf apna record dekh sakte hain |
| Trainee management | Naam, roll no, batch/trade, Google email, saal ki total leave |
| Screenshot se auto attendance | Biometric/attendance app ka screenshot chuno, ML Kit OCR naam + in-time + out-time padh leta hai |
| Aaj ki hazri | Present / Absent / Leave count, har trainee ka in-out time |
| Monthly report | Present, Absent, Half day, Late, leave liye/bache, average in-out, total hours |
| 5-din hafta | Mon-Fri working days; Saturday aur Sunday off |
| CNDGT holidays | Holiday list app me + server dashboard me; holiday par kisi ki absent nahi lagti |
| Cloud sync | App se data server par push; admin dashboard browser me |

## Google login setup (ek baar karna hai)

1. [Google Cloud Console](https://console.cloud.google.com/) → naya project
2. **APIs & Services → OAuth consent screen** bharo (External, apna email)
3. **Credentials → Create credentials → OAuth client ID → Web application**
4. Client ID copy karo (`xxxxx.apps.googleusercontent.com`)
5. Local build ke liye `gradle.properties` me daalo:
   ```properties
   WEB_CLIENT_ID=xxxxx.apps.googleusercontent.com
   ```
   CI ke liye: repo → Settings → Secrets and variables → Actions → naya secret
   `WEB_CLIENT_ID` me wahi value daalo.

Bina client ID ke app login screen par error dega (screenshot/attendance sab local hai,
sirf sign-in nahi hoga).

## Admin kaun hai

Default admin email: **riteshsayam2004@gmail.com** (app ke Settings me "Admin emails" field
se aur emails add kar sakte hain, comma se alag karke).

- Admin: sab trainees, screenshot import, holidays, settings, sync — sab kuch
- Trainee: sirf apna record (email se link hona chahiye — Trainees tab me email daalo)

## App kaise banaye (GitHub Actions)

Push karte hi APK ban jata hai:

1. Repo ke **Actions** tab me jao → `Build APK` workflow
2. Latest run kholo → **Artifacts** → `cits-attendance-apk` download karo
3. `app-debug.apk` phone me install karo

Local build:

```bash
gradle :app:assembleDebug      # APK: app/build/outputs/apk/debug/
gradle :app:testDebugUnitTest  # parser + working days tests
```

## App use kaise kare

1. Google se sign in karo
2. **Trainees** tab → `+` → naam, roll, batch, Google email, total leave
3. **Screenshot** tab → biometric app ka screenshot chuno → rows check karo → save
4. **Aaj** tab → `Badlo` se manual in/out, full leave, half day, absent
5. **Report** tab → mahine ka pura hisaab
6. **Settings** → server URL, token, portal URL, admin emails, holidays, sign out

## Server (cloud sync + admin dashboard)

Zero dependency — sirf Node.js 18+:

```bash
cd server
APP_TOKEN="$(openssl rand -hex 32)" GOOGLE_CLIENT_ID="xxxxx.apps.googleusercontent.com" node server.js
# browser: http://localhost:8080
```

Render / Railway / VPS par `server/` folder deploy karo (`node server.js`). Dono environment variables
required hain: `APP_TOKEN` (kam-se-kam 32 random bytes; `openssl rand -hex 32` se generate karein)
aur `GOOGLE_CLIENT_ID` (Google OAuth Web Client ID). `ADMIN_EMAILS` optional hai.
Server in secrets ke bina start nahi hoga / Google login reject karega.
Data `server/data.json` me save hota hai; persistent disk/volume attach karein, warna host redeploy
ya restart ke baad file-based data lost ho sakta hai. Registrations bhi isi file me persist hoti hain.

Dashboard me: aaj ki hazri, monthly summary (working days + holidays ke saath),
aur CNDGT holidays add/remove.

### API

| Method | Path | Kaam |
|---|---|---|
| GET | `/` | Admin dashboard |
| GET | `/api/state` | Poora data |
| GET | `/api/summary?month=YYYY-MM` | Monthly summary |
| GET | `/api/today` | Aaj ki hazri (holiday/off day ke saath) |
| GET | `/api/holidays` | Holiday list |
| POST | `/api/holidays` | `{"action":"add","date":"2026-12-03","name":"..."}` |
| POST | `/api/sync` | App ka data push (trainees, attendance, holidays, user) |

Sab API calls me header: `X-Auth-Token: <APP_TOKEN>`

## CNDGT portal ke baare me (important)

App me **portal JSON URL** field hai. Do cheezein import ho sakti hain:

- Attendance: `{"records":[{"name":"Ritesh Sayam","date":"2026-12-01","in":"09:02","out":"17:35"}]}`
- Holidays: `{"holidays":[{"date":"2026-12-25","name":"Christmas"}]}`

Agar portal sirf login ke baad dikhta hai (koi API nahi), to data khud nahi aa sakta —
us case me screenshot (attendance) aur holidays manual add karo.

## Structure

```
app/                      Android app (Kotlin + Jetpack Compose + ML Kit + Credential Manager)
  src/main/java/com/cits/attendance/
    Models.kt             data + working days (5-din hafta + holidays)
    AttendanceParser.kt   screenshot text -> naam/in/out
    AuthManager.kt        Google Sign-In
    AppViewModel.kt       data, summary, leave balance, holidays, sync
    MainActivity.kt       shell + tabs (role ke hisaab se)
    LoginScreen.kt        Google login
    Screens.kt            Aaj, Trainees, Screenshot, Report, Holidays, Settings
  src/test/...            parser + working days tests
server/                   Node.js sync server + admin dashboard
.github/workflows/        APK build
```

## Note

- Working days: Mon-Fri. Holiday list ka din bhi working day nahi.
- Absent = working days − present − half day − leave (holiday/off day count nahi hote).
- Leave balance = total leave − (full leave + 0.5 × half day).
- Data phone me local save hota hai; server offline ho to bhi app chalta hai.
