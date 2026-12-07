# CITS Attendance website

`docs/index.html` - ek hi file me landing page, Google login aur trainee dashboard.

## Host kaise kare (GitHub Pages, free)

1. Repo me `docs/` folder upload karo (index.html + icon.png)
2. Repo -> Settings -> Pages -> Source: `main` branch, folder **/docs**
3. Save karke 1-2 minute ruko
4. Site live: `https://ritesh04-ai.github.io/Cits-Attendance/`

## Website ko chalane ke liye

1. Server deploy karo (`server/server.js`, `node server.js`, env `APP_TOKEN` + `GOOGLE_CLIENT_ID`)
2. Website kholo -> "Server settings" -> Server URL + Google Web Client ID daalo -> Save
3. "Google se sign in" dabao -> apni attendance, in/out time aur leave balance dikhega

## Login kaise kaam karta hai

- Website Google ID token leti hai, server use Google ke tokeninfo endpoint se verify karta hai
- Jis email ko admin banana hai wo `ADMIN_EMAILS` env me (default: riteshsayam2004@gmail.com)
- Admin ko sab trainees ka data dikhta hai, trainee ko sirf apna
- Trainee ka record link karne ke liye app me trainee ka Google email daalo

## Zaroori

- Google Cloud Console me apni website ka URL (authorized JavaScript origin) add karo:
  `https://ritesh04-ai.github.io`
- Server par env: `APP_TOKEN`, `GOOGLE_CLIENT_ID`, `ADMIN_EMAILS`
