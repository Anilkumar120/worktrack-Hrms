# WorkTrack HRMS — Leave & Onboarding update

## Leave policy
- RH unlocks after the employee completes 6 months of service with this company; prior-company experience does not count.
- PL accrues 1.75 days by default on the 22nd at 10:00 Asia/Kolkata, after one completed month of company service. The daily cron endpoint performs the credit once and the earned balance carries forward.
- RH and FL are annual entitlements. HR can prepare policies for the current year and the next three years.
- FL is initially labelled Festival / Floating Leave; HR must set the actual company meaning and quota.
- Comp-off is separate. HR/Admin grants it with a verified extra-work reason; the earned balance carries forward.
- Pending and approved leave reservations are reflected in available balances.

## Resignation
- The default minimum notice period is 45 calendar days.
- PL can reduce the notice period only after HR enables the setting and approves the resignation request. Company policy and employment agreement should be reviewed before enabling it.

## Employee profile and records
- Fresher and experienced onboarding flows show different prior-employer fields.
- Supports photo, signature, education proof, prior salary slip, prior appointment letter, experience letter and relieving letter uploads.
- Bank account, PAN and Aadhaar are encrypted at rest; employee documents are stored in a private folder outside `public`.
- HR assigns reporting managers and can issue employee-specific contract/policy documents for acknowledgement.

## App access
- PWA manifest/service worker support adding the app to a compatible mobile browser's home screen.
- OTP is required for initial sign-in and the same browser/device session remains signed in for 30 days before OTP is required again.

## Important configuration
- HR must enter and verify each year's festival/public holiday/Restricted Holiday dates; the app does not automatically know future festival dates.
- The `accrue-leave` and `mark-absences` endpoints require a daily hosting scheduler. They do not execute automatically unless a cron/scheduler is configured.
- FL meaning, Comp-off earning criteria, leave carry-forward caps/expiry, and resignation PL adjustment should be approved by HR before production use.
