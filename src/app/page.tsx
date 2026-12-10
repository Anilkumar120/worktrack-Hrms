import { getCurrentUser, safeUser } from "@/lib/auth";
import LoginScreen from "@/components/LoginScreen";
import Dashboard from "@/components/Dashboard";

export const dynamic = "force-dynamic";
export default async function HomePage() {
  const user = await getCurrentUser();
  return user ? <Dashboard initialUser={safeUser(user)} /> : <LoginScreen />;
}
