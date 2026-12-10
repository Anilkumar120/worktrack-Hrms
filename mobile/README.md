# WorkTrack HRMS Mobile App

This is a native Android and iOS client built with Expo SDK 58 / React Native 0.88. It connects to the WorkTrack Next.js backend in the parent folder. It is not a website wrapper.

## Included native workflows

- Employee ID + registered mobile OTP login; a 30-day bearer session is saved in iOS Keychain / Android Keystore through `expo-secure-store`.
- Role-aware dashboard, company milestones and employee/team overview within the user's server-authorized scope.
- Check-in/check-out using foreground GPS only at the moment the employee taps the attendance action. The server remains authoritative for the configured office geofence.
- Leave application and request history.
- Manager/HR/Admin review screens for requests the backend authorizes, with mandatory reviewer remarks.
- HR inbox, profile and protected-field masking.
- Expo push token registration; leave and attendance-correction workflow events send mobile push notifications when EAS push credentials are configured.

The full HR administration console (employee onboarding, contracts, holiday/policy editing, documents and configuration) remains available in the responsive web Admin/HR portal. Native mobile shows role-authorized daily workflows and summaries.

## Requirements

- Node.js 22.13 or newer (the user's Node 24 runtime is suitable).
- A deployed WorkTrack backend reachable over HTTPS. A phone cannot use `localhost` on the developer's PC as its backend URL.
- An Expo account for EAS cloud builds.
- For Android publication: a Google Play Console developer account.
- For iOS publication: an Apple Developer account and App Store Connect access.

## Configure API URL

1. Copy `.env.example` to `.env` in this `mobile` folder.
2. Set `EXPO_PUBLIC_API_URL` to the public HTTPS URL of your WorkTrack web backend, without a trailing slash. Example: `https://hrms.company-domain.in`.
3. Run `npm install` and then `npx expo install --fix` to align Expo packages with SDK 58.

The mobile app uses the same backend database and role permissions. Do not put database credentials, SMS secrets, email secrets or encryption keys in the mobile `.env`; only the public API URL and EAS project ID belong there.

## Local development on a device

```powershell
cd D:\Projects\worktrack-hrms\mobile
Copy-Item .env.example .env
# Edit .env and set EXPO_PUBLIC_API_URL to a reachable HTTPS backend URL
npm install
npx expo install --fix
npx expo start
```

Login/attendance/leave UI can be exercised with the Expo development app once the backend is reachable. Remote push notifications require a native development build, not Expo Go on Android.

## Push notifications

1. From the mobile folder run `npx eas-cli login` then `npx eas-cli init`.
2. Set `EAS_PROJECT_ID` to the UUID assigned to the EAS project in `.env` (or paste it into `extra.eas.projectId` in `app.config.ts`).
3. Configure Android FCM v1 credentials and iOS APNs credentials in the EAS project.
4. Create a development/preview build and install it on a real device.
5. The app requests notification permission, obtains an Expo push token and registers it with `POST /api/mobile/push-token`.

Push tokens are stored by the backend and are removed from the account on app sign-out. Push delivery is best-effort and does not block HR approval workflows.

## Build for stores

```powershell
# Android preview APK for device testing
npx eas-cli build --platform android --profile preview

# Android production AAB for Google Play
npx eas-cli build --platform android --profile production

# iOS production IPA (EAS cloud build works from Windows)
npx eas-cli build --platform ios --profile production
```

Before the first build, confirm the bundle identifiers in `app.config.ts` are unique and owned/controlled by your organization. The sample currently uses `in.connectbroadband.worktrack`. Do not change an identifier after publishing the app.

When the signed binaries are ready, create the app records in Play Console and App Store Connect, complete store listing metadata, privacy disclosures, screenshots, age rating, support contact and review notes. Then submit through EAS or upload the `.aab` / `.ipa` manually:

```powershell
npx eas-cli submit --platform android --profile production
npx eas-cli submit --platform ios --profile production
```

Submission uploads the signed binary; Google and Apple still perform their own review and decide when the app is released.

## Important production checks

- Complete and legally review the privacy policy at `https://YOUR-HRMS-DOMAIN/privacy`; replace the template placeholders with the employer's legal name and verified privacy/HR contact.
- Configure HTTPS, SMS OTP gateway, encryption key, database backups and private document storage on the backend.
- Test geofence behaviour on real devices at the office boundary; GPS accuracy can vary by device and environment.
- Test all roles (Admin, HR, Manager, Employee), account deactivation, session expiry and push delivery before production.
- Apple/Google store approval is not guaranteed by a successful EAS build.
