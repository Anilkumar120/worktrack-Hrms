# WorkTrack HRMS — Employee Attendance & HR Management

A standalone Next.js 16 + Prisma application for employee attendance, geofence check-in/out, leave requests, manager approvals, employee records and an in-app HR helpdesk. It is intentionally separate from the Connect Broadband CMS project.

## Included in this build

- Employee OTP login using Employee ID + registered mobile number. Admin/HR create employee accounts first; there is no open public employee registration.
- Same-device login session lasts 30 days in an HttpOnly cookie. After expiry, employee verifies OTP again. Installable PWA manifest/service worker supports Add to Home Screen on supported mobile browsers.
- Employee, Executive, Manager, HR, Admin and Super Admin roles with server-side authorization.
- HR assigns a reporting manager during onboarding or employee profile maintenance. Managers can review only employees assigned to them.
- Server-side check-in/check-out with GPS distance validation against a configurable office radius (100 m by default).
- On-time check-in through 09:45 India time is Present; after the configured threshold it is Half Day. Exactly 09:45 is treated as on time.
- Check-out before configured standard end time is flagged as Early Checkout.
- Employee attendance history and CSV export; monthly present/half-day attendance is counted separately from absence records.
- Attendance correction request with reason for incorrect check-in/half-day or check-out time; manager/HR/Admin review with mandatory remark. Original values and reviewer decision are retained.
- Annual RH policy: default eligibility after 6 completed months of service with the current company. It applies to both fresher and experienced hires; prior experience does not count as company tenure.
- Monthly PL accrual: default 1.75 days on the 22nd at 10:00 Asia/Kolkata, only after at least one completed month of company service. A daily scheduled accrual job performs the credit once; duplicate credits are blocked. Earned PL carries forward between calendar years.
- FL is configurable by HR (label, description and annual quota). The starter default label is Festival / Floating Leave. Confirm your company meaning and quota before applying it. If your company uses “FL” to mean something else, change this label/description in Settings before employees apply.
- Compensatory Off (Comp-off) is separate from FL. HR/Admin can grant it after verifying work performed on a weekly off/company holiday and entering a reason. Earned Comp-off carries forward; employee sees it only after a grant.
- RH/FL are annual policy entitlements; HR can configure current and up to three upcoming calendar years. A new year's policy is copied from the prior year on first access. HR must verify and update upcoming festival/holiday dates manually.
- Resignation request with reason and requested last working date. Default notice period is 45 calendar days. PL may reduce the notice period only when HR enables that option in the annual policy, the employee has enough unreserved PL, and HR approves the resignation.
- Employee onboarding profile: employee ID, name, mobile, email, date of birth, fresher/experienced status, department, designation, joining date, education, blood group, manager, bank/IFSC, PAN, Aadhaar, UAN/EPFO, ESI, emergency contact and current/permanent addresses.
- Experienced-employee-specific fields/documents: previous company, previous salary/CTC, salary slip, appointment letter, experience letter and relieving letter. These fields/uploads are hidden for freshers in onboarding.
- Private document upload for photo, signature, education proof, bank proof, PAN/Aadhaar and prior-employer documents. Access requires authentication and authorization; files are stored outside `public`.
- HR can assign individual employment contracts/company policies to an employee ID. Employees can read and acknowledge them in the app. Email notices are sent when an email webhook is configured.
- Manager approvals limited to their assigned team. HR/Admin can review eligible leave/correction/resignation requests according to role permissions.
- Employee/HR in-app helpdesk with threaded messages. Optional email notifications through an HTTP email gateway.
- Admin company/office geofence and attendance time settings; Admin audit trail; annual holiday calendar.
- QTL Pulse-style HR Portal shortcuts for AMS, E-Separation, Employee Search, Library, Mediclaim, My Profile, My Team, Holiday List, Payroll Portal, Upcoming Events and Policies/Forms.
- Tour/OD, Comp-off earning, attendance regularization and LWP-F/PL-F regularization service requests with manager/HR remarks and status tracking. Approved Tour/OD and regularization requests update the date-level attendance record.
- Private medical certificate upload; HR-managed Mediclaim records with encrypted policy numbers; HR-uploaded private Library/Policy/Form/holiday documents; employee-facing event announcements.
- FL, PL and RH balance summary including zero balances; 30-day maximum leave-encashment policy note at separation (HR settlement calculation remains manual).
- Company-wide birthday, work-anniversary and 58-year retirement-eligibility milestone cards. Birthday and work-anniversary wishes are generated for the employee by a daily email job; retirement reminders go to the employee, assigned manager and HR. Only HR/Admin can record retirement with a required remark.
- Daily milestone email, absence-marking and PL accrual endpoints for a hosting scheduler. Sundays are treated as weekly off in this starter configuration.

## 1. Requirements

- Node.js 20.9+ (Node 22/24 recommended)
- npm
- A modern browser with location permission

## 2. Install on Windows (PowerShell)

Extract this folder, open PowerShell in the `worktrack-hrms` folder, then run:

```powershell
Copy-Item .env.example .env
npm install
```

Generate a strong encryption key and place it in `.env` before adding real PAN/Aadhaar values:

```powershell
$bytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Fill($bytes)
$key = -join ($bytes | ForEach-Object { $_.ToString('x2') })
$content = Get-Content .env -Raw
$content = [regex]::Replace($content, '(?m)^ENCRYPTION_KEY=.*$', "ENCRYPTION_KEY=`"$key`"")
$cronBytes = New-Object byte[] 32
[Security.Cryptography.RandomNumberGenerator]::Fill($cronBytes)
$cronSecret = [Convert]::ToHexString($cronBytes).ToLower()
$content = [regex]::Replace($content, '(?m)^CRON_SECRET=.*$', "CRON_SECRET=`"$cronSecret`"")
Set-Content .env $content
```

Keep `CRON_SECRET` private. The hosting scheduler must send it as `Authorization: Bearer <CRON_SECRET>` to the cron endpoints.

Create the local SQLite database and initial Super Admin:

```powershell
npx prisma generate
npx prisma db push
npm run db:seed
```

Start the app:

```powershell
npm run dev
```

Open `http://localhost:3000`.

## 3. First login

The seed creates a Super Admin from these `.env` values:

- `SEED_ADMIN_EMPLOYEE_ID` (default `ADMIN001`)
- `SEED_ADMIN_MOBILE` (default `9999999999`)

Enter those values on the login page and request an OTP. In local development only, the test OTP appears on-screen and in the terminal. In production, the OTP is not returned by the API; an SMS gateway must be configured.

After login:

1. Open **Settings**.
2. Click **Use this device's location** while physically at the company office. Allow browser location permission. Or enter latitude/longitude manually.
3. Keep the radius at 100 metres (or set an allowed value from 20 to 1,000 metres).
4. Save settings.
5. Open **Employees** and create each employee with a unique Employee ID and registered mobile number.
6. Assign managers to employees so that manager approvals are correctly scoped.

## 4. Attendance rules

The application uses server time in `Asia/Kolkata`, not the employee's device clock. GPS coordinates are supplied by the browser and checked server-side using the Haversine distance calculation.

- `check-in time <= lateAfter`: Present.
- `check-in time > lateAfter`: Half Day.
- `check-out time < standardEnd`: Early Checkout flag.
- Both actions are blocked when the employee is outside the configured radius.
- The browser must grant location permission.
- The application captures location only when the employee checks in or checks out. It does not continuously track location.

A browser GPS reading can be inaccurate or spoofed on a compromised device. This build validates the received coordinates and radius but is not a guarantee against GPS spoofing. For stronger assurance, use managed devices and a device-attestation/location-integrity provider.

## 5. Scheduled jobs: absence marking and leave accrual

Cron endpoints do not run by themselves. Configure your hosting provider's scheduler to call both endpoints every day. Use `CRON_SECRET` as a bearer token.

**A. Absence marking** — run once after midnight in Asia/Kolkata (for example, 00:05 IST). It marks the previous date Absent when an active employee has no check-in and no approved leave. It skips Sundays.

```text
GET /api/cron/mark-absences
Authorization: Bearer <CRON_SECRET>
```

**B. PL accrual and annual balance maintenance** — run daily at or after 10:00 Asia/Kolkata (for example, 10:05 IST). The endpoint credits PL only on/after the policy date/time and only after one completed service month. It also prepares the upcoming year's policy and refreshes annual RH/FL quotas at year rollover.

```text
GET /api/cron/accrue-leave
Authorization: Bearer <CRON_SECRET>
```

For a cPanel cron job, use `curl` with an `Authorization: Bearer ...` header. For local Windows testing, you can call the endpoint from PowerShell after starting the app; do not expose the secret in screenshots or source control.

The scheduler must be configured in your hosting environment. Without it, PL will not accrue automatically and absent records will not be created automatically. Add the real company holiday and weekly-off calendar before using attendance reports for payroll.

## 6. SMS and email integrations

### SMS OTP

Production OTP delivery uses a generic HTTP webhook configured with:

- `SMS_GATEWAY_URL`
- `SMS_GATEWAY_TOKEN` (optional)

The webhook receives a POST request with JSON:

```json
{ "to": "registered-mobile", "message": "Your WorkTrack login OTP is 123456. It expires in 5 minutes." }
```

Your SMS provider adapter must translate this payload to the provider's approved API and comply with India DLT/template requirements. Local development uses a development OTP and does not call the gateway.

### HR email notifications

Configure:

- `HR_EMAIL_ADDRESS`
- `EMAIL_GATEWAY_URL`
- `EMAIL_GATEWAY_TOKEN` (optional)

The email webhook receives POST JSON `{ "to": "...", "subject": "...", "text": "..." }`. If no email gateway is configured, the in-app HR inbox still works; emails are simply not sent.

## 7. Database and deployment

The included default database is SQLite for quick local setup. Before storing PAN, Aadhaar or bank account values, set a unique random 32-byte `ENCRYPTION_KEY` (64 hex characters); the app refuses to encrypt sensitive fields when this key is missing/invalid. For production or multi-instance use, use managed PostgreSQL and change `provider = "sqlite"` to `provider = "postgresql"` in `prisma/schema.prisma`, retain `url = env("DATABASE_URL")`, set a PostgreSQL `DATABASE_URL`, and use Prisma migrations (`prisma migrate dev` in development, `prisma migrate deploy` in production). Back up the database and encryption key securely.

Set the following production environment variables:

- `DATABASE_URL`
- `ENCRYPTION_KEY` (64 hex characters / 32 random bytes; never rotate without a re-encryption plan)
- `SEED_ADMIN_EMPLOYEE_ID`, `SEED_ADMIN_MOBILE`, `SEED_ADMIN_NAME`
- `SMS_GATEWAY_URL`, optional `SMS_GATEWAY_TOKEN`
- `EMAIL_GATEWAY_URL`, optional `EMAIL_GATEWAY_TOKEN`, `HR_EMAIL_ADDRESS`
- `CRON_SECRET`

Do not deploy with the development OTP path. Ensure the hosting runtime sets `NODE_ENV=production`.

## 8. Important production items still to configure / extend

This is a functional starter/MVP, not yet a payroll-certified or compliance-certified HRMS. Before using it for payroll or legal records, have the workflows reviewed and configure the company's real policies. In particular:

- FL's exact meaning/quota must be confirmed by HR. The starter default is Festival / Floating Leave; Comp-off is already modelled as a separate HR-granted balance.
- Festival dates do not come from a live holiday provider. HR must verify and enter each year's public holidays, festival dates and Restricted Holiday options.
- PL and Comp-off carry forward in this build. Carry-forward caps, expiry, encashment and partial-day/half-day leave rules are not yet configurable.
- Resignation policy defaults to a 45-calendar-day notice. PL notice adjustment is disabled until HR explicitly enables it; the legal/employment contract must govern the final rule.
- Payroll calculations, payslips, biometric-device integration and direct EPFO/ESIC API integration are not included. QTL payroll portal link opens the external service; it is not a data/API integration.
- Employee and HR portal documents are stored in the local `private-uploads` directory in this starter build. Do not use ephemeral server disk in production (for example, serverless function filesystems). Connect durable private object storage, backups and malware scanning before production.
- Configure a production SMS provider adapter and validate India DLT templates before launch. Configure the email webhook for notifications.
- The email integration is a generic webhook; connect it to your approved email provider.
- Add a production SMS provider adapter and validate DLT templates before launch.
- Review privacy notices, employee consent, data retention, access logs and applicable Indian employment/data-protection requirements with your company/legal team. Keep Aadhaar/PAN/bank details restricted; only Admin can view decrypted values in the starter UI.
- The admin can deactivate accounts; destructive deletion is intentionally not exposed so attendance/audit history is retained.

## 9. Useful commands

```powershell
npm run typecheck
npx prisma studio
npm run build
npm run start
```

## 10. Project structure

```text
prisma/schema.prisma       Database models and roles
prisma/seed.ts             Initial Super Admin + company settings
src/app/page.tsx           Session-aware app entry point
src/components/             Login and role-aware dashboard UI
src/app/api/                OTP, attendance, leave, contracts, resignation, documents, approvals, employees, inbox, settings and cron APIs
src/lib/                    Authentication, encryption, geofence, permissions, audit utilities
public/                     PWA manifest, icons and service worker
```


## HR portal menu update

See `CHANGELOG-HR-PORTAL.md` for the QTL Pulse-style menu, AMS service requests, medical certificate upload, Mediclaim, reporting matrix, private Library/Policy/Form uploads, holiday calendar, events and external payroll/holiday links. To update an existing Windows installation without overwriting its `.env`, SQLite database or private documents, follow `UPDATE-WINDOWS.md`, then run `npx prisma generate` and `npx prisma db push`.


## 11. Employee milestones, retirement and role-specific dashboards

- The Overview calendar shows company-wide birthdays and work anniversaries to signed-in employees, Managers, HR and Admin. It shows only display name, Employee ID, department/designation and the event date; it does not return full dates of birth or other private documents.
- Retirement eligibility is age-derived and appears in the company milestone feed for all signed-in roles. The configured default is 58 years and Admin can change it in Settings. The date is calculated from the employee's date of birth; the dashboard returns the eligibility date and employee name, not the stored date of birth. 29 February birthdays are treated as 28 February in non-leap years.
- Retirement is not processed automatically. HR/Admin must review the employee record and company policy, then use **Mark retired** with a required decision remark. Recording retirement disables the employee's login but retains attendance, leave and audit history. A separate approved rehire process is required to reactivate a retired account.
- Birthday and work-anniversary emails are generated once on the event date and sent to the employee's registered email. Retirement reminders are sent 90 days, 30 days and on the eligibility date to the employee, their assigned manager and `HR_EMAIL_ADDRESS`.
- Email delivery uses the `EMAIL_GATEWAY_URL` webhook. The application POSTs `{ "to": "...", "subject": "...", "text": "..." }` and optionally uses `EMAIL_GATEWAY_TOKEN` as a Bearer token. Pending/failed notices are retained and retried by later daily cron runs. The provider webhook must deliver the email; no email is sent until this is configured.

### Role access model

| Role | Dashboard/data scope |
|---|---|
| SUPER_ADMIN / ADMIN | Company-wide employee, HR, attendance, leave, settings and audit access. |
| HR | HR-managed employee, Executive and Manager records; HR profile views mask PAN, Aadhaar and bank values. HR cannot change Admin roles or the retirement-age setting. |
| MANAGER | Only the manager's own account and employees assigned to that manager for team attendance, requests and approvals. |
| EMPLOYEE / EXECUTIVE | Own attendance, leave, requests, profile, documents and contracts; company milestone feed (birthday, work anniversary and retirement eligibility). |

All roles use the same WorkTrack visual design, while the dashboard metrics, navigation and API results are scoped by role on the server. Hiding a menu item is not the security boundary; each API also checks the signed-in role and employee relationship.

### Daily milestone email scheduler

Call the protected endpoint once a day after setting `CRON_SECRET`:

```http
GET /api/cron/milestone-emails
Authorization: Bearer <CRON_SECRET>
```

For cPanel/Linux cron jobs, use the following example (replace the domain and secret with your own values):

```cron
30 2 * * * curl -fsS -H "Authorization: Bearer YOUR_CRON_SECRET" https://your-domain.example/api/cron/milestone-emails >/dev/null 2>&1
35 4 * * * curl -fsS -H "Authorization: Bearer YOUR_CRON_SECRET" https://your-domain.example/api/cron/accrue-leave >/dev/null 2>&1
45 18 * * * curl -fsS -H "Authorization: Bearer YOUR_CRON_SECRET" https://your-domain.example/api/cron/mark-absences >/dev/null 2>&1
```

These examples run milestone email at `08:00 Asia/Kolkata`, PL accrual check at `10:05 Asia/Kolkata`, and previous-day absence marking at `00:15 Asia/Kolkata`. The absence job processes the previous calendar day and currently treats Sunday as the weekly off; configure/confirm the company's weekly-off and holiday policy before enabling it. All cron endpoints require the same `Authorization: Bearer <CRON_SECRET>` header. Configure a durable scheduler on the production host; opening the dashboard does not run the jobs automatically.

Before production, confirm the company's official retirement effective-date rule, notice/leave policy, email provider and cron timing with HR. This build uses the employee's 58th birthday (or the configured age) as the eligibility date; it does not decide statutory retirement or full-and-final settlement.


## Native Android and iOS application

A real Expo React Native client is included in `mobile/`. It uses the same Next.js backend and server-side role permissions. Follow `mobile/README.md` for HTTPS API configuration, push notification credentials, EAS Android/iOS builds, and store submission. The mobile OTP flow returns a bearer session only to requests that identify as the native WorkTrack client; web login continues to use httpOnly cookies.

The employer privacy-policy template is available at `/privacy` and must be customized and legally reviewed before store submission.
#   w o r k t r a c k - H r m s  
 