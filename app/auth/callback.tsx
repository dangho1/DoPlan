import * as Linking from "expo-linking";
import React, { useEffect } from "react";
import { ActivityIndicator, Platform, View } from "react-native";
import { AppText, LogoMark } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { parseAuthLink } from "@/lib/authLinking";
import { supabase } from "@/lib/supabase";

/**
 * Landing screen for the Supabase password-recovery deep link
 * (doplan://auth/callback#access_token=...). The root layout also listens for
 * this link, so this screen is a defensive fallback and never dead-ends.
 */
export default function AuthCallback() {
  const { colors, spacing } = useTheme();

  useEffect(() => {
    const handleCallback = async () => {
      try {
        if (Platform.OS === "web") {
          const hashParams = new URLSearchParams(window.location.hash.substring(1));
          const accessToken = hashParams.get("access_token");
          const refreshToken = hashParams.get("refresh_token");
          if (accessToken && refreshToken) {
            await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });
          }
          return;
        }

        const url = await Linking.getInitialURL();
        if (!url) return;

        const { accessToken, refreshToken } = parseAuthLink(url);
        if (!accessToken || !refreshToken) return;

        await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
      } catch (error) {
        console.error("Callback error:", error);
      }
    };

    handleCallback();
  }, []);

  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.canvas,
        padding: spacing.xxl,
      }}
    >
      <LogoMark size={56} />
      <ActivityIndicator color={colors.primary} style={{ marginTop: spacing.xxl }} />
      <AppText variant="callout" tone="secondary" style={{ marginTop: spacing.md }}>
        Finishing sign in…
      </AppText>
    </View>
  );
}
