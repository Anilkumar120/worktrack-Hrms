# WorkTrack HR Portal additions

## QTL Pulse-style employee self-service menu
- HR Portal shortcuts: AMS, Leave, E-Separation, Employee Search, Library, Mediclaim, My Profile, My Team, Holiday List, Payroll Portal, Upcoming Events, Policy & Forms, Request Status Report, Medical Certificate Upload, Attendance Regularization and Reporting Matrix.
- The supplied QTL 2026 holiday PDF and QTL payroll portal are included as external shortcuts. They remain separate websites and may require their own login.
- Leave balance snapshot shows FL, PL and RH including zero balances. The source portal's stated maximum of 30 encashable days is shown as an HR policy reference, not calculated automatically in full-and-final settlement.

## Attendance and request workflows
- Employees can request Tour / Official Duty (OD), Comp-off earning, Attendance regularization, LWP-F regularization and PL-F regularization.
- Managers can review only their assigned team; HR/Admin can review all. A reviewer remark is required.
- On approval, Tour/OD marks attendance as ON_DUTY; Comp-off earning credits the Comp-off balance; attendance regularization writes the approved check-in/check-out; LWP-F and PL-F mark the selected date(s) accordingly.
- Existing Leave page continues to handle RH, PL, FL and Comp-off leave applications.
- Medical certificate uploads are stored in the private employee document area.

## HR Library / Policies / Forms / Events
- HR/Admin can publish resource text, secure private PDF/JPG/PNG/WEBP/DOCX uploads, or external https/http links.
- Employees must be signed in to download private HR resources. HR/Admin can hide or republish entries.
- Upcoming events are date-based resources; holidays remain in the company holiday calendar.

## Mediclaim and reporting
- HR/Admin can create employee-specific Mediclaim records; policy numbers are encrypted at rest and only masked values are displayed.
- Manager views are restricted to assigned direct reports. HR/Admin can search the active employee directory and view reporting-manager assignments.

## Boundaries
- This is a WorkTrack implementation of the supplied portal menu/workflows, not a live integration or data sync with pulse.infotelconnect.com or hrpay4u.infotelconnect.com. Existing external QTL links may ask for separate credentials.
- Payroll calculations, insurer claim submission, statutory EPFO/ESIC transactions, and final leave encashment calculations are not implemented as integrations.
- Company HR must approve the policy meaning and entitlement for FL, LWP-F, PL-F, Tour/OD and Comp-off before production use.
- Shared HR resources use private application storage on the server; production hosting must use persistent private storage or object storage.
