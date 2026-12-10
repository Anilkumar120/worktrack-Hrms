# Native Mobile App Update

- Added `mobile/`, an Expo SDK 58 / React Native 0.88 native Android/iOS application.
- Added mobile OTP bearer-session flow while retaining web httpOnly cookie authentication.
- Added secure session storage with Expo SecureStore.
- Added mobile GPS check-in/check-out using foreground location permission only at attendance time.
- Added leave requests, leave balances, HR inbox, profile, role-scoped team and manager/HR/Admin approval views.
- Added push token registration/removal endpoint and Prisma `PushDevice` model.
- Added best-effort push notifications for new leave requests and leave/attendance-correction decisions.
- Added public privacy-policy template at `/privacy`; employer must review and replace organization contact information before store release.
- Added EAS build/submit configuration and Windows instructions in `mobile/README.md`.

Not yet completed by this source package: actual signed APK/AAB/IPA, Firebase/APNs/EAS credentials, live SMS/email provider setup, production server deployment, store listing assets/metadata, and Google/Apple review.
