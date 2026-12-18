# School Timetable Coordinator

Minimalist black-and-white web application for a school coordinator to manage Higher Secondary (11th & 12th) timetables, handle absent teachers, enforce scheduling constraints, sync with Google Sheets, and export all classes into a single print-ready PDF.

## 1. Configure Login IDs & Passwords in Code

Edit [`config/allowedAccounts.ts`](./config/allowedAccounts.ts) and add or change the IDs and passwords allowed to sign in:

```ts
export const ALLOWED_ACCOUNTS: readonly CoordinatorAccount[] = [
  {
    id: 'coordinator',
    password: 'school@2026',
    name: 'School Coordinator',
  },
];
```

Every login and session check verifies the ID and password on the backend and issues an `HttpOnly` signed session cookie.

## 2. Connect Google Sheets as Storage (Optional)

By default, updates are saved locally in `server/data/school-state.json`. To store and sync all Teachers, Classes, Subjects, Timings, Absentees, and Generated Timetables in a Google Sheet:

1. Create a Service Account in Google Cloud Console (`Google Sheets API` enabled) and save its JSON key as `service-account.json` in the project folder (or set `GOOGLE_SERVICE_ACCOUNT_EMAIL` + `GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY` in `.env` / Vercel).
2. Share your target Google Sheet as **Editor** with the Service Account's `client_email`.
3. Set `GOOGLE_SPREADSHEET_ID` in `.env` (or paste your Sheet URL inside **Tab 5** in the app).

## 3. Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:5173`.
