# Elora Media Tracker

A private web app where Elora Media's team records events, videos, costs and team pay, and sees what each event earned.

## Parts

- `src`: the app (React, TypeScript, Tailwind). Every sum is in `src/lib/calc.ts`, and every report in `src/lib/reportData.ts`.
- `sql`: the database, in the order the files were run on Supabase.
  The first super admins are added by hand at the end of `sql/011_super_admin.sql`.
- `supabase/functions/manage-team`: invites, and removing or restoring access.
- `supabase/functions/weekly-report`: the Monday email. It uses the app's own sums, so run `npm run pack:weekly-report` after changing those files and upload `dist-functions/weekly-report.js`.
- `supabase/functions/send-push`: sends alerts to phones and computers. Deploy it with Verify JWT off, after `sql/006_notifications.sql` and before `sql/007_push.sql`.
- `supabase/functions/sheet-record`: gives the admin's Google Sheet its rows. Deploy it with Verify JWT off, after `sql/009_google_sheet.sql` and `sql/010_people.sql`. People have a key and sheet of their own.
- `public/elora-people.xlsx`: the blank list people fill in. Its headings must stay ones that `src/lib/peopleImport.ts` knows.

## Commands

- `npm run dev` starts the app. It needs `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local`.
- `npm run build` checks the types and builds. `npm run lint` looks for mistakes.

## Secrets, kept in Supabase only

`APP_URLS`, `SMTP_USER` and `SMTP_PASSWORD`, under Edge Functions, Secrets.

## Emails from Supabase

`supabase/email-templates` holds the invite and reset emails. Paste each one into Supabase under Authentication, Emails, Templates. Use the subjects `Reset your Elora password ({{ slice .TokenHash 0 6 }})` and `Join the Elora Media team app`: the changing code in the reset subject stops Gmail from grouping those emails and hiding the repeated text. They open the app with a one-time code, which is used only when the person presses Continue. The standard Supabase link is used up when a mail service opens it to check it.

## Netlify

A change on `main` is a live release and costs credits. `[skip netlify]` in a commit message or pull request title skips it. Without that, every push to a pull request makes a free preview at `https://deploy-preview-NUMBER--elorafintrack.netlify.app`, which uses the real database.
