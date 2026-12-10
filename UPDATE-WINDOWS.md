# Update an existing Windows WorkTrack folder with the QTL-style HR Portal

Use this update when your existing project is already at `D:\Projects\worktrack-hrms` and you want to add the HR portal modules from `WorkTrack-HRMS-Portal-Update.zip`.

## 1. Download and extract the update

Download `WorkTrack-HRMS-Portal-Update.zip` into your Windows Downloads folder. Then open PowerShell and run:

```powershell
# Back up environment and database files when present.
if (Test-Path "D:\Projects\worktrack-hrms\.env") {
  Copy-Item "D:\Projects\worktrack-hrms\.env" "D:\Projects\worktrack-hrms\.env.backup" -Force
}
if (Test-Path "D:\Projects\worktrack-hrms\prisma\dev.db") {
  Copy-Item "D:\Projects\worktrack-hrms\prisma\dev.db" "D:\Projects\worktrack-hrms\prisma\dev.db.backup" -Force
}

Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\WorkTrack-HRMS-Portal-Update.zip" -DestinationPath "D:\Projects\WorkTrackPortalUpdate" -Force
robocopy "D:\Projects\WorkTrackPortalUpdate\worktrack-hrms" "D:\Projects\worktrack-hrms" /E /XD node_modules .next private-uploads /XF .env dev.db dev.db-journal
Set-Location "D:\Projects\worktrack-hrms"
```

Robocopy exit codes 0–7 indicate success or success with copied files; 8 or above indicates a copy error. The command deliberately preserves your existing `.env`, SQLite database, dependencies/build output and `private-uploads` documents.

## 2. Install / approve package scripts

This update does not add an external runtime dependency. Since npm 11 may have blocked Prisma/esbuild scripts during your first install, approve them once if you have not already done so:

```powershell
npm install-scripts approve @prisma/client prisma @prisma/engines esbuild
npm install
```

## 3. Apply the database schema update

Keep your existing encryption key unchanged. Then run:

```powershell
npx prisma generate
npx prisma db push
```

This adds the HR service-request, private portal-resource and Mediclaim tables to the existing local database. It is an additive schema update; do not delete `prisma\dev.db`.

**Do not run `npm run db:seed` again** if your existing Super Admin and employee records are already in the database.

## 4. Start the updated app

```powershell
npm run dev
```

Open `http://localhost:3000`, sign in and open **HR Portal** from the sidebar.

## 5. New HR portal modules

- AMS, Leave/Tour/OD/Comp-off/RH shortcuts, E-Separation and request status.
- Attendance, LWP-F and PL-F regularization workflows; medical certificate upload.
- Employee Search, My Team, Reporting Matrix, My Profile and Mediclaim.
- HR-managed private Library, Policy, Forms, holiday documents and Upcoming Events.
- QTL Holiday List 2026 and Payroll Portal external shortcuts.
- FL / PL / RH balance snapshot and 30-day leave-encashment policy reference.

## Important limitations

- The QTL Pulse and payroll links open separate external sites; this app does not sign in to or synchronize data with those systems.
- The 2026 holiday PDF is the exact link supplied for the source portal. HR should upload/enter the approved holiday calendar for the current/upcoming year.
- The 30-day encashment note is informational; full-and-final encashment calculation remains a manual HR/payroll process.
- HR portal uploaded files are stored in `private-uploads\hr-portal`. Back up this directory. For production, use durable private object storage rather than an ephemeral server disk.
- Before production use, configure real SMS/email gateways, cron jobs, PostgreSQL and the company's verified attendance/leave policy.
