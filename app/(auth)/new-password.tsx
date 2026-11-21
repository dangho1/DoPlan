import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardToolbar } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Button, Field, LogoMark } from "../../components/ui";
import { useTheme } from "../../hooks/useTheme";
import { supabase } from "../../lib/supabase";

interface NewPasswordProps {
  onSuccess: () => void;
  onBack: () => void;
}

export default function NewPassword({ onSuccess, onBack }: NewPasswordProps) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleUpdatePassword = async () => {
    setPasswordError(null);
    setConfirmError(null);
    setFormError(null);

    if (password.length < 6) {
      setPasswordError("Use at least 6 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setConfirmError("Passwords don't match.");
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);

    if (error) {
      if (error.message.toLowerCase().includes("password")) {
        setPasswordError(error.message);
      } else {
        setFormError(error.message);
      }
      return;
    }

    onSuccess();
  };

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
          accessibilityLabel="Cancel"
          onPress={onBack}
          hitSlop={12}
          style={{ width: 40, height: 40, justifyContent: "center", marginLeft: -8 }}
        >
          <Ionicons name="chevron-back" size={24} color={colors.ink} />
        </Pressable>

        <LogoMark size={44} style={{ marginTop: spacing.xl }} />
        <AppText variant="title" style={{ marginTop: spacing.xl }}>
          Choose a new password
        </AppText>
        <AppText variant="body" tone="secondary" style={{ marginTop: spacing.xs }}>
          Make it something you haven&apos;t used before.
        </AppText>

        <View style={{ marginTop: spacing.xxl }}>
          <Field
            label="New password"
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              setPasswordError(null);
            }}
            error={passwordError}
            secure
            autoCapitalize="none"
            textContentType="newPassword"
            placeholder="At least 6 characters"
            icon="lock-closed-outline"
          />
          <Field
            label="Confirm new password"
            value={confirmPassword}
            onChangeText={(value) => {
              setConfirmPassword(value);
              setConfirmError(null);
            }}
            error={confirmError}
            secure
            autoCapitalize="none"
            textContentType="newPassword"
            placeholder="Repeat your password"
            icon="lock-closed-outline"
            returnKeyType="go"
            onSubmitEditing={handleUpdatePassword}
          />

          {formError ? (
            <AppText variant="footnote" tone="danger" style={{ marginBottom: spacing.md }}>
              {formError}
            </AppText>
          ) : null}

          <Button label="Save password" size="lg" loading={loading} onPress={handleUpdatePassword} />
        </View>
      </KeyboardAwareScrollView>

      <KeyboardToolbar />
    </View>
  );
}
