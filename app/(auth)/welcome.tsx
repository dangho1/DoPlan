import { Ionicons } from "@expo/vector-icons";
import * as AppleAuthentication from "expo-apple-authentication";
import { PRIVACY_URL, TERMS_URL } from "@/lib/appLinks";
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
import { AppText, Button, LogoMark } from "../../components/ui";
import { useTheme } from "../../hooks/useTheme";
import { supabase } from "../../lib/supabase";

interface WelcomeScreenProps {
  onEmailSignUp: () => void;
  onLogin: () => void;
}

export default function WelcomeScreen({ onEmailSignUp, onLogin }: WelcomeScreenProps) {
  const { colors, spacing, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  const [appleLoading, setAppleLoading] = useState(false);

  async function signInWithApple() {
    if (appleLoading) return;
    setAppleLoading(true);

    try {
      const isAvailable = await AppleAuthentication.isAvailableAsync();
      if (!isAvailable) {
        Alert.alert(
          "Apple sign in unavailable",
          "Apple sign in only works on supported Apple devices.",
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
        Alert.alert("Apple sign in failed", "Apple did not return a sign-in token. Try again.");
        return;
      }

      const { error } = await supabase.auth.signInWithIdToken({
        provider: "apple",
        token: credential.identityToken,
      });

      if (error) {
        Alert.alert("Apple sign in failed", error.message);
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
          "Apple sign in failed",
          error instanceof Error ? error.message : "Something went wrong. Try again.",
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
          One family,{"\n"}one plan.
        </AppText>

        <AppText
          variant="body"
          tone="secondary"
          align="center"
          style={{ marginTop: spacing.md, maxWidth: 300 }}
        >
          Share the calendar, the pickup runs and the costs — without another group chat.
        </AppText>
      </View>

      <View style={styles.actions}>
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

        <Button
          label="Continue with email"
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
            Already have an account?{" "}
            <AppText variant="callout" tone="primary" weight="600">
              Sign in
            </AppText>
          </AppText>
        </Pressable>

        <AppText variant="caption" tone="muted" align="center" style={{ marginTop: spacing.sm }}>
          By continuing you agree to the{" "}
          <AppText
            variant="caption"
            tone="primary"
            accessibilityRole="link"
            onPress={() => Linking.openURL(TERMS_URL)}
          >
            Terms of Service
          </AppText>
          {" "}and{" "}
          <AppText
            variant="caption"
            tone="primary"
            accessibilityRole="link"
            onPress={() => Linking.openURL(PRIVACY_URL)}
          >
            Privacy Policy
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
    paddingHorizontal: 24,
  },
  hero: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  actions: {
    gap: 10,
  },
  appleButton: {
    width: "100%",
    height: 54,
  },
});
