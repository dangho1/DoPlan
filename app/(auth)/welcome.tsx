import { Ionicons } from "@expo/vector-icons";
import * as AppleAuthentication from "expo-apple-authentication";
import { PRIVACY_URL, TERMS_URL } from "@/lib/appLinks";
import { useLanguage } from "@/lib/i18n";
import { useLinkedCode } from "@/lib/linkedCode";
import React, { useState } from "react";
import {
  Alert,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GoogleButton } from "../../components/GoogleButton";
import { PasteInvite } from "../../components/PasteInvite";
import { AppText, Button, LogoMark } from "../../components/ui";
import { useTheme } from "../../hooks/useTheme";
import { authErrorKey } from "../../lib/authErrors";
import { env } from "../../lib/env";
import { signInWithGoogle } from "../../lib/googleSignIn";
import { supabase } from "../../lib/supabase";

interface WelcomeScreenProps {
  onEmailSignUp: () => void;
  onLogin: () => void;
}

export default function WelcomeScreen({ onEmailSignUp, onLogin }: WelcomeScreenProps) {
  const { colors, spacing, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [appleLoading, setAppleLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const { t } = useLanguage();
  const isInvited = !!useLinkedCode();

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
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.canvas,
          paddingTop: insets.top + spacing.lg,
          paddingBottom: insets.bottom + spacing.lg,
        },
      ]}
    >
      <View style={styles.hero}>
        <LogoMark size={72} />

        <AppText variant="display" align="center" style={{ marginTop: spacing.xxl }}>
          {t(isInvited ? "welcome.invitedTitle" : "welcome.title")}
        </AppText>

        <AppText
          variant="body"
          tone="secondary"
          align="center"
          style={{ marginTop: spacing.md, maxWidth: 300 }}
        >
          {t(isInvited ? "welcome.invitedSubtitle" : "welcome.subtitle")}
        </AppText>
      </View>

      <View style={styles.actions}>
        {isInvited ? null : <PasteInvite />}

        {Platform.OS === "ios" ? (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={
              isDark
                ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
            }
            cornerRadius={14}
            style={[styles.appleButton, appleLoading && { opacity: 0.5 }]}
            onPress={signInWithApple}
          />
        ) : null}

        {env.googleSignIn ? (
          <GoogleButton busy={googleLoading} onPress={continueWithGoogle} />
        ) : null}

        <Button
          label={t("welcome.email")}
          size="lg"
          onPress={onEmailSignUp}
          icon="mail-outline"
          variant={Platform.OS === "ios" ? "secondary" : "primary"}
        />

        <Pressable
          accessibilityRole="button"
          onPress={onLogin}
          hitSlop={10}
          style={{ alignItems: "center", paddingVertical: spacing.md }}
        >
          <AppText variant="callout" tone="secondary">
            {t("welcome.haveAccount")}{" "}
            <AppText variant="callout" tone="primary" weight="600">
              {t("welcome.signIn")}
            </AppText>
          </AppText>
        </Pressable>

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
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: 16,
  },
  hero: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
  },
  actions: {
    gap: 10,
    width: "100%",
    maxWidth: 480,
    alignSelf: "center",
    paddingBottom: 16,
  },
  appleButton: {
    width: "100%",
    height: 54,
  },
});
