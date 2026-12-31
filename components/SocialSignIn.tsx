import * as AppleAuthentication from "expo-apple-authentication";
import { GoogleButton } from "@/components/GoogleButton";
import { AppText } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { PRIVACY_URL, TERMS_URL } from "@/lib/appLinks";
import { authErrorKey } from "@/lib/authErrors";
import { env } from "@/lib/env";
import { signInWithGoogle } from "@/lib/googleSignIn";
import { useLanguage } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import React, { useState } from "react";
import { Alert, Linking, Platform } from "react-native";

/**
 * Apple and Google. The same to sign in as to create an account, so they are both
 * where a new account is made and where somebody comes back.
 */
export function SocialSignIn() {
  const { isDark } = useTheme();
  const { t } = useLanguage();
  const [appleLoading, setAppleLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  async function continueWithGoogle() {
    if (googleLoading) return;
    setGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      Alert.alert(
        t("auth.googleFailed"),
        t(authErrorKey(error instanceof Error ? error.message : "")),
      );
    } finally {
      setGoogleLoading(false);
    }
  }

  async function signInWithApple() {
    if (appleLoading) return;
    setAppleLoading(true);

    try {
      const isAvailable = await AppleAuthentication.isAvailableAsync();
      if (!isAvailable) {
        Alert.alert(
          t("auth.appleUnavailable"),
          t("auth.appleUnavailableBody"),
        );
        return;
      }

      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });

      if (!credential.identityToken) {
        Alert.alert(t("auth.appleFailed"), t("auth.appleNoToken"));
        return;
      }

      const { error } = await supabase.auth.signInWithIdToken({
        provider: "apple",
        token: credential.identityToken,
      });

      if (error) {
        Alert.alert(t("auth.appleFailed"), t(authErrorKey(error.message)));
        return;
      }

      const givenName = credential.fullName?.givenName ?? undefined;
      const familyName = credential.fullName?.familyName ?? undefined;
      const fullName = [givenName, familyName].filter(Boolean).join(" ");

      if (fullName || givenName || familyName) {
        await supabase.auth.updateUser({
          data: {
            full_name: fullName || undefined,
            given_name: givenName,
            family_name: familyName,
          },
        });
      }
    } catch (error) {
      const code = error instanceof Error ? (error as Error & { code?: string }).code : undefined;
      if (code !== "ERR_REQUEST_CANCELED") {
        Alert.alert(
          t("auth.appleFailed"),
          t(authErrorKey(error instanceof Error ? error.message : "")),
        );
      }
    } finally {
      setAppleLoading(false);
    }
  }

  return (
    <>
      {Platform.OS === "ios" ? (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={
            isDark
              ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
              : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
          }
          cornerRadius={14}
          style={[{ width: "100%", height: 54 }, appleLoading && { opacity: 0.5 }]}
          onPress={signInWithApple}
        />
      ) : null}

      {env.googleSignIn ? (
        <GoogleButton busy={googleLoading} onPress={continueWithGoogle} />
      ) : null}
    </>
  );
}

/** Goes with the buttons, as they can create an account. */
export function TermsNote() {
  const { t } = useLanguage();
  const { spacing } = useTheme();

  return (
    <AppText variant="caption" tone="muted" align="center" style={{ marginTop: spacing.sm }}>
      {t("welcome.termsPrefix")}{" "}
      <AppText
        variant="caption"
        tone="primary"
        accessibilityRole="link"
        onPress={() => Linking.openURL(TERMS_URL)}
      >
        {t("welcome.terms")}
      </AppText>
      {" "}{t("welcome.and")}{" "}
      <AppText
        variant="caption"
        tone="primary"
        accessibilityRole="link"
        onPress={() => Linking.openURL(PRIVACY_URL)}
      >
        {t("welcome.privacy")}
      </AppText>
      .
    </AppText>
  );
}
