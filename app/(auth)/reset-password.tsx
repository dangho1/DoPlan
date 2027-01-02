import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardToolbar } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Button, Field, LogoMark } from "../../components/ui";
import { useTheme } from "../../hooks/useTheme";
import { getAuthRedirectUrl } from "../../lib/authRedirect";
import { useLanguage } from "../../lib/i18n";
import { supabase } from "../../lib/supabase";

interface ResetPasswordProps {
  email: string;
  onEmailChange: (email: string) => void;
  onBack: () => void;
}

export default function ResetPassword({ email, onEmailChange, onBack }: ResetPasswordProps) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleResetPassword() {
    const normalizedEmail = email.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError(t("reset.invalidEmail"));
      return;
    }

    setError(null);
    setLoading(true);

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
      redirectTo: getAuthRedirectUrl(),
    });

    setLoading(false);

    if (resetError) {
      setError(t("reset.sendError"));
      return;
    }

    // Always report success, even for an unknown address: telling the visitor
    // whether an account exists leaks who is registered (DOP-91). The copy
    // below makes that behaviour clear without revealing anything.
    setSent(true);
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top + spacing.sm,
          paddingBottom: insets.bottom + spacing.xxl,
          paddingHorizontal: spacing.lg,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.goBack")}
          onPress={onBack}
          hitSlop={12}
          style={{ width: 40, height: 40, justifyContent: "center", marginLeft: -8 }}
        >
          <Ionicons name="chevron-back" size={24} color={colors.ink} />
        </Pressable>

        {sent ? (
          <View style={{ flex: 1, justifyContent: "center", alignItems: "center" }}>
            <View
              style={{
                width: 72,
                height: 72,
                borderRadius: 36,
                backgroundColor: colors.primarySoft,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Ionicons name="paper-plane-outline" size={30} color={colors.primary} />
            </View>
            <AppText variant="title" align="center" style={{ marginTop: spacing.xl }}>
              {t("reset.sentTitle")}
            </AppText>
            <AppText
              variant="body"
              tone="secondary"
              align="center"
              style={{ marginTop: spacing.sm }}
            >
              {t("reset.sentBody", { email: email.trim() })}
            </AppText>
            <Button
              label={t("reset.backToSignIn")}
              onPress={onBack}
              variant="secondary"
              style={{ marginTop: spacing.xxl }}
            />
          </View>
        ) : (
          <>
            <LogoMark size={44} style={{ marginTop: spacing.xl }} />
            <AppText variant="title" style={{ marginTop: spacing.xl }}>
              {t("reset.title")}
            </AppText>
            <AppText variant="body" tone="secondary" style={{ marginTop: spacing.xs }}>
              {t("reset.subtitle")}
            </AppText>

            <View style={{ marginTop: spacing.xxl }}>
              <Field
                label={t("reset.emailLabel")}
                value={email}
                onChangeText={(value) => {
                  onEmailChange(value);
                  setError(null);
                }}
                error={error}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="emailAddress"
                placeholder={t("auth.emailPlaceholder")}
                icon="mail-outline"
                returnKeyType="send"
                onSubmitEditing={handleResetPassword}
              />

              <Button label={t("reset.sendLink")} size="lg" loading={loading} onPress={handleResetPassword} />
            </View>
          </>
        )}
      </KeyboardAwareScrollView>

      <KeyboardToolbar />
    </View>
  );
}
