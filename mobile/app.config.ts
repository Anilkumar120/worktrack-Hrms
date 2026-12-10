import type { ExpoConfig } from "expo/config";

const config: ExpoConfig = {
  name: "WorkTrack HRMS",
  slug: "worktrack-hrms",
  scheme: "worktrack",
  version: "1.0.0",
  orientation: "portrait",
  icon: "./assets/icon.png",
  userInterfaceStyle: "light",
  newArchEnabled: true,
  ios: {
    bundleIdentifier: "in.connectbroadband.worktrack",
    supportsTablet: true,
    infoPlist: {
      NSLocationWhenInUseUsageDescription: "WorkTrack uses your location only when you record office attendance, to verify that you are within the company attendance area.",
    },
  },
  android: {
    package: "in.connectbroadband.worktrack",
    versionCode: 1,
    permissions: ["ACCESS_COARSE_LOCATION", "ACCESS_FINE_LOCATION", "POST_NOTIFICATIONS"],
    adaptiveIcon: { backgroundColor: "#0B2F55", foregroundImage: "./assets/adaptive-icon.png" },
  },
  plugins: [
    ["expo-location", { locationWhenInUsePermission: "Allow WorkTrack to verify your location only when you record attendance at the office." }],
    ["expo-notifications", { color: "#0B2F55", defaultChannel: "worktrack-updates" }],
    ["expo-secure-store", { configureAndroidBackup: true }],
  ],
  extra: {
    apiBaseUrl: process.env.EXPO_PUBLIC_API_URL ?? "https://YOUR-HRMS-DOMAIN.example",
    eas: { projectId: process.env.EAS_PROJECT_ID ?? "" },
  },
};

export default config;
