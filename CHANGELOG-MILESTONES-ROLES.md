# Milestones, retirement and role access update

- Added company milestone feed for birthdays, work anniversaries and retirement eligibility across all signed-in roles; only HR/Admin can process retirement.
- Added daily email event generation for employee birthday/work anniversary and retirement reminders (90 days, 30 days and eligibility date). Email notices are idempotent and pending/failed deliveries are retried.
- Added HR/Admin retirement processing with a required remark; retired accounts are disabled and their historic records remain.
- Added Admin-configurable retirement age (default 58).
- Managers can approve leave and attendance/OD regularization for assigned employees; Comp-off earning, resignation and HR-only requests remain with HR/Admin.
- Tightened server-side dashboard query scopes: Admin/Super Admin company-wide, HR employee/executive/manager scope, Manager assigned team, Employee own records.
- Aligned HR profile, contract, document and Comp-off permissions for the HR-managed Manager role.
- Retired accounts cannot be reactivated through the ordinary employee editor.

Email and scheduler configuration is documented in `README.md`. Full local build and production provider testing must be run on the target host.
