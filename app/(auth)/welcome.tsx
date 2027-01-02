import { useLanguage } from "@/lib/i18n";
import { useLinkedCode } from "@/lib/linkedCode";
import React from "react";
import { Ionicons } from "@expo/vector-icons";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PasteInvite } from "../../components/PasteInvite";
import { SocialSignIn, TermsNote } from "../../components/SocialSignIn";
import { AppText, Button, LogoMark } from "../../components/ui";
import { useTheme } from "../../hooks/useTheme";

interface WelcomeScreenProps {
  onEmailSignUp: () => void;
  onLogin: () => void;
}

export default function WelcomeScreen({ onEmailSignUp, onLogin }: WelcomeScreenProps) {
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { language, setLanguage, t } = useLanguage();
  const isInvited = !!useLinkedCode();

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
      {/* In the other language, for whoever cannot read this one. */}
      <Pressable
        accessibilityRole="button"
        onPress={() => setLanguage(language === "sv" ? "en" : "sv")}
        hitSlop={10}
        style={{
          alignSelf: "flex-end",
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingVertical: spacing.sm,
        }}
      >
        <Ionicons name="globe-outline" size={18} color={colors.inkSecondary} />
        <AppText variant="callout" tone="secondary">
          {language === "sv" ? "English" : "Svenska"}
        </AppText>
      </Pressable>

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

        <SocialSignIn />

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

        <TermsNote />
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
});
