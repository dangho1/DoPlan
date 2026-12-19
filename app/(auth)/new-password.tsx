import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { KeyboardAwareScrollView, KeyboardToolbar } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Button, Field, LogoMark } from "../../components/ui";
import { useTheme } from "../../hooks/useTheme";
import { useLanguage } from "../../lib/i18n";
import { authErrorKey } from "../../lib/authErrors";
import { supabase } from "../../lib/supabase";

interface NewPasswordProps {
  onSuccess: () => void;
  onBack: () => void;
}

export default function NewPassword({ onSuccess, onBack }: NewPasswordProps) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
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
      setPasswordError(t("auth.minCharacters"));
      return;
    }
    if (password !== confirmPassword) {
      setConfirmError(t("auth.passwordsDontMatch"));
      return;
    }

    setLoading(true);
    const { error } = await supabase.auth.updateUser({ password });
    setLoading(false);

    if (error) {
      if (error.message.toLowerCase().includes("password")) {
        setPasswordError(t(authErrorKey(error.message)));
      } else {
        setFormError(t(authErrorKey(error.message)));
      }
      return;
    }

    onSuccess();
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View
        style={{
          paddingTop: insets.top + spacing.sm,
          paddingHorizontal: spacing.xxl,
        }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("common.cancel")}
          onPress={onBack}
          hitSlop={12}
          style={{ width: 40, height: 40, justifyContent: "center", marginLeft: -8 }}
        >
          <Ionicons name="chevron-back" size={24} color={colors.ink} />
        </Pressable>
      </View>

      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          flexGrow: 1,
          paddingBottom: insets.bottom + spacing.xxl,
          paddingHorizontal: spacing.xxl,
        }}
      >
        <LogoMark size={44} style={{ marginTop: spacing.sm }} />
        <AppText variant="title" style={{ marginTop: spacing.xl }}>
          {t("auth.chooseNewPassword")}
        </AppText>
        <AppText variant="body" tone="secondary" style={{ marginTop: spacing.xs }}>
          {t("auth.chooseNewPasswordSubtitle")}
        </AppText>

        <View style={{ marginTop: spacing.xxl }}>
          <Field
            label={t("auth.newPassword")}
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              setPasswordError(null);
            }}
            error={passwordError}
            secure
            autoCapitalize="none"
            textContentType="newPassword"
            placeholder={t("auth.passwordPlaceholder")}
            icon="lock-closed-outline"
          />
          <Field
            label={t("auth.confirmNewPassword")}
            value={confirmPassword}
            onChangeText={(value) => {
              setConfirmPassword(value);
              setConfirmError(null);
            }}
            error={confirmError}
            secure
            autoCapitalize="none"
            textContentType="newPassword"
            placeholder={t("auth.confirmPlaceholder")}
            icon="lock-closed-outline"
            returnKeyType="go"
            onSubmitEditing={handleUpdatePassword}
          />

          {formError ? (
            <AppText variant="footnote" tone="danger" style={{ marginBottom: spacing.md }}>
              {formError}
            </AppText>
          ) : null}

          <Button label={t("auth.savePassword")} size="lg" loading={loading} onPress={handleUpdatePassword} />
        </View>
      </KeyboardAwareScrollView>

      <KeyboardToolbar />
    </View>
  );
}
