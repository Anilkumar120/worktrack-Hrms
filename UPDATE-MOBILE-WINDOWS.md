# WorkTrack HRMS mobile update – Windows

This archive includes the complete latest WorkTrack web/backend source plus the native `mobile` Expo project. Back up `.env` and `prisma/dev.db` before copying source files.

## 1. Extract and merge source safely

```powershell
Expand-Archive -LiteralPath "$env:USERPROFILE\Downloads\WorkTrack-HRMS-Mobile-Update.zip" -DestinationPath "D:\Projects\WorkTrackMobileUpdate" -Force

cd D:\Projects\worktrack-hrms
Copy-Item .env .env.backup -Force
if (Test-Path .\prisma\dev.db) { Copy-Item .\prisma\dev.db .\prisma\dev.db.backup -Force }

robocopy "D:\Projects\WorkTrackMobileUpdate\worktrack-hrms" "D:\Projects\worktrack-hrms" /E /XD node_modules .next private-uploads mobile\node_modules mobile\.expo /XF .env dev.db dev.db-journal
```

## 2. Update backend schema

```powershell
cd D:\Projects\worktrack-hrms
npm install
npx prisma generate
npx prisma db push
npm run typecheck
```

This schema update adds `PushDevice` records for mobile push tokens and switches no existing employee/session data off. Keep a separate backup anyway.

## 3. Configure the mobile API URL

Deploy the WorkTrack backend on HTTPS first. In a physical phone app, `localhost` means the phone itself, not the Windows PC.

```powershell
cd D:\Projects\worktrack-hrms\mobile
Copy-Item .env.example .env
notepad .env
```

Set `EXPO_PUBLIC_API_URL` to the public HTTPS backend URL. Do not put the database URL, SMS gateway token, email gateway token or encryption key in the mobile `.env`.

## 4. Install and run the native app

```powershell
npm install
npx expo install --fix
npx expo start
```

To test remote push notifications, configure EAS + FCM/APNs and install a development/preview native build; Expo Go on Android does not support remote push from SDK 53 onward.

## 5. Store builds

```powershell
npx eas-cli login
npx eas-cli init
# Set EAS_PROJECT_ID in mobile\.env to the project UUID returned by EAS.

# Android APK for internal/phone testing
npx eas-cli build --platform android --profile preview

# Android AAB for Google Play
npx eas-cli build --platform android --profile production

# iOS IPA (EAS cloud build can be initiated from Windows)
npx eas-cli build --platform ios --profile production
```

Complete Google Play Console / App Store Connect listing, legal/privacy disclosures, screenshots and credentials, then submit:

```powershell
npx eas-cli submit --platform android --profile production
npx eas-cli submit --platform ios --profile production
```

Store review and release are controlled by Google and Apple. This source update does not include a pre-signed APK/AAB/IPA or store approval.
