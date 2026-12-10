# WorkTrack HRMS — Employee Attendance & HR Management

A standalone Next.js 16 + Prisma application for employee attendance, geofence check-in/out, leave requests, manager approvals, employee records and an in-app HR helpdesk. It is intentionally separate from the Connect Broadband CMS project.

## Included in this build

- Password-only login using Employee ID + password. Admin/HR create employee accounts first; there is no open public employee registration.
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
## Password-only login

- Login uses Employee ID + password on web and native mobile. OTP/SMS login endpoints and the OtpCode table are removed.
- Passwords are stored as salted scrypt hashes, not plaintext. Ten failed attempts for an Employee ID trigger a 15-minute lock.
- Admin/HR must set an initial password when creating employees. Admin/HR can reset employee passwords from the employee detail profile; resetting revokes the employee's active sessions.
- Set `SEED_ADMIN_PASSWORD` to a unique password of at least 12 characters in Vercel Production Environment Variables before deployment. Also set `SEED_ADMIN_EMPLOYEE_ID`, `SEED_ADMIN_MOBILE` and `SEED_ADMIN_NAME` to the real Super Admin details.
- Vercel Build Command: `npx prisma generate && npx prisma migrate deploy && npm run db:seed && npx next build`.
- The seed creates the initial Super Admin and fills a missing password for that account, but it does not overwrite a password that already exists.
- Existing employee accounts have no password until Admin/HR sets one through the employee profile. No default employee password is created.
