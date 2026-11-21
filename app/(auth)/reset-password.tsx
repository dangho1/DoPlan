import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardToolbar } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Button, Field, LogoMark } from "../../components/ui";
import { useTheme } from "../../hooks/useTheme";
import { getAuthRedirectUrl } from "../../lib/authRedirect";
import { supabase } from "../../lib/supabase";

interface ResetPasswordProps {
  onBack: () => void;
}

export default function ResetPassword({ onBack }: ResetPasswordProps) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function handleResetPassword() {
    const normalizedEmail = email.trim().toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError("Enter a valid email address.");
      return;
    }

    setError(null);
    setLoading(true);

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
      redirectTo: getAuthRedirectUrl(),
    });

    setLoading(false);

    if (resetError) {
      setError("Couldn't send the email right now. Try again in a moment.");
      return;
    }

    // Always report success, even for an unknown address: telling the visitor
    // whether an account exists leaks who is registered.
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
          paddingHorizontal: spacing.xxl,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Go back"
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
              Email sent
            </AppText>
            <AppText
              variant="body"
              tone="secondary"
              align="center"
              style={{ marginTop: spacing.sm }}
            >
              If an account exists for {email.trim()}, a reset link is on its way. Check spam if it
              doesn&apos;t arrive in a few minutes.
            </AppText>
            <Button
              label="Back to sign in"
              onPress={onBack}
              variant="secondary"
              style={{ marginTop: spacing.xxl }}
            />
          </View>
        ) : (
          <>
            <LogoMark size={44} style={{ marginTop: spacing.xl }} />
            <AppText variant="title" style={{ marginTop: spacing.xl }}>
              Reset your password
            </AppText>
            <AppText variant="body" tone="secondary" style={{ marginTop: spacing.xs }}>
              We&apos;ll email you a link to choose a new one.
            </AppText>

            <View style={{ marginTop: spacing.xxl }}>
              <Field
                label="Email"
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  setError(null);
                }}
                error={error}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                textContentType="emailAddress"
                placeholder="you@example.com"
                icon="mail-outline"
                returnKeyType="send"
                onSubmitEditing={handleResetPassword}
              />

              <Button label="Send reset link" size="lg" loading={loading} onPress={handleResetPassword} />
            </View>
          </>
        )}
      </KeyboardAwareScrollView>

      <KeyboardToolbar />
    </View>
  );
}
