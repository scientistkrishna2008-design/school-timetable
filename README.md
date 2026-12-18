# School Timetable Coordinator

Minimalist black-and-white web application for a school coordinator to manage Higher Secondary (11th & 12th) timetables, handle absent teachers, enforce scheduling constraints, sync with Google Sheets, and export all classes into a single print-ready PDF.

## 1. Verify Authorized Google Accounts in Code

Edit [`config/allowedAccounts.ts`](./config/allowedAccounts.ts) and add the exact Google email addresses allowed to use the portal:

```ts
export const ALLOWED_GOOGLE_ACCOUNTS: readonly string[] = [
  'scientistkrishna2008@gmail.com',
  'coordinator@school.edu',
];
```

Every login and session check verifies the Google ID token on the backend and enforces this allowlist.

## 2. Enable Live Google Sign-In

1. Create an **OAuth 2.0 Web Client ID** in Google Cloud Console (`APIs & Services -> Credentials`).
2. Add your app origin (e.g. `http://localhost:5173` for dev, or your production domain) to **Authorized JavaScript origins**.
3. Copy `.env.example` to `.env` and set:

```env
GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
VITE_GOOGLE_CLIENT_ID=your-client-id.apps.googleusercontent.com
SESSION_SECRET=a-long-random-secret
```

## 3. Connect Google Sheets as Storage (Optional)

By default, updates are saved locally in `server/data/school-state.json`. To store and sync all Teachers, Classes, Subjects, Timings, Absentees, and Generated Timetables in a Google Sheet:

1. In Google Cloud Console, enable **Google Sheets API** (`APIs & Services -> Library`).
2. Create a **Service Account** (`APIs & Services -> Credentials -> Create Credentials -> Service Account`) and download its JSON key file (e.g. `service-account.json` in the project folder).
3. Create a blank Google Sheet and click **Share** -> paste the Service Account's `client_email` as **Editor**.
4. Add to `.env`:
   ```env
   GOOGLE_SERVICE_ACCOUNT_KEY_FILE=service-account.json
   GOOGLE_SPREADSHEET_ID=your-spreadsheet-id-or-url
   ```
   *(Or omit `GOOGLE_SPREADSHEET_ID` and paste your Sheet URL inside **Tab 5: Timings, Constraints & Sheet Sync** in the app.)*

When connected to a blank sheet, the app automatically creates and seeds all tabs (`Settings`, `Timings`, `Teachers`, `Classes`, `Subjects`, `Absentees`, `Fixed_Slots`, `Generated_Timetable`).

## 4. Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.
