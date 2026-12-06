import { Redirect } from "expo-router";

export default function AuthCallback() {
  // RootLayout finishes the exchange before mounting the authenticated routes.
  return <Redirect href="/(tabs)" />;
}
