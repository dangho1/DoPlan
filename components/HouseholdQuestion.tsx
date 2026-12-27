import { HouseholdChoices } from "@/components/HouseholdChoices";
import { AppText, LogoMark } from "@/components/ui";
import { useSaveHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { HOUSEHOLDS, type Household } from "@/lib/household";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import React from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** The first thing a new account is asked, as it decides what the app shows. */
export function HouseholdQuestion({ onSaved }: { onSaved: (household: Household) => void }) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const offline = useIsOffline();
  const save = useSaveHousehold(onSaved);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.canvas }}
      // Low on the screen, near the thumb.
      contentContainerStyle={{
        flexGrow: 1,
        justifyContent: "flex-end",
        paddingTop: insets.top + spacing.xl,
        paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.lg,
        paddingHorizontal: spacing.lg,
        maxWidth: 640,
        width: "100%",
        alignSelf: "center",
      }}
    >
      <LogoMark size={44} />
      <AppText variant="title" accessibilityRole="header" style={{ marginTop: spacing.xl }}>
        {t("household.question")}
      </AppText>
      <AppText
        variant="body"
        tone="secondary"
        style={{ marginTop: spacing.xs, marginBottom: spacing.xl }}
      >
        {t("household.questionBody")}
      </AppText>
      <HouseholdChoices
        options={HOUSEHOLDS}
        saving={save.isPending && !offline ? save.variables : undefined}
        onChoose={(household) => {
          if (!offline) save.mutate(household);
        }}
      />
      <View style={{ minHeight: 24, marginTop: spacing.sm }}>
        {offline || save.isError ? (
          <AppText variant="footnote" tone={offline ? "secondary" : "danger"}>
            {t(offline ? "start.offline" : "household.saveFailed")}
          </AppText>
        ) : null}
      </View>
    </ScrollView>
  );
}
