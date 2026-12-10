import * as SecureStore from "expo-secure-store";
import Constants from "expo-constants";

const configuredUrl = String(Constants.expoConfig?.extra?.apiBaseUrl ?? "").trim();
export const API_BASE_URL = configuredUrl.replace(/\/$/, "");
const TOKEN_KEY = "worktrack_mobile_session";
const PUSH_TOKEN_KEY = "worktrack_mobile_push_token";

export async function getToken() {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export async function saveToken(token: string) {
  await SecureStore.setItemAsync(TOKEN_KEY, token, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}

export async function clearToken() {
  await SecureStore.deleteItemAsync(TOKEN_KEY);
}

export async function api<T = any>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  if (!API_BASE_URL || API_BASE_URL.includes("YOUR-HRMS-DOMAIN")) {
    throw new Error("Mobile app API URL is not configured. Set EXPO_PUBLIC_API_URL to your live HTTPS WorkTrack website URL.");
  }
  const accessToken = token === undefined ? await getToken() : token;
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(options.headers ?? {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || `Request failed (${response.status}).`);
  return data as T;
}

export async function registerPushToken(accessToken: string) {
  try {
    const Notifications = await import("expo-notifications");
    const Device = await import("expo-device");
    const { Platform } = await import("react-native");
    if (!Device.isDevice || !["ios", "android"].includes(Platform.OS)) return;
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("worktrack-updates", {
        name: "WorkTrack updates",
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: "#0B2F55",
      });
    }
    const permission = await Notifications.getPermissionsAsync();
    const finalPermission = permission.granted ? permission : await Notifications.requestPermissionsAsync();
    if (!finalPermission.granted) return;
    const projectId = String(Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId ?? "");
    if (!projectId) return;
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await SecureStore.setItemAsync(PUSH_TOKEN_KEY, token);
    await api("/api/mobile/push-token", {
      method: "POST",
      body: JSON.stringify({ expoPushToken: token, platform: Platform.OS, deviceName: Device.deviceName ?? undefined }),
    }, accessToken);
  } catch (error) {
    // Push registration is optional and must not block login or attendance.
    console.warn("Push registration skipped:", error);
  }
}

export async function unregisterPushToken(accessToken: string) {
  try {
    const pushToken = await SecureStore.getItemAsync(PUSH_TOKEN_KEY);
    if (pushToken) {
      await api("/api/mobile/push-token", { method: "DELETE", body: JSON.stringify({ expoPushToken: pushToken }) }, accessToken);
      await SecureStore.deleteItemAsync(PUSH_TOKEN_KEY);
    }
  } catch (error) {
    console.warn("Unable to unregister WorkTrack push token:", error);
  }
}
