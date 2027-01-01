import { alertFailed } from "@/lib/alertNotSaved";
import { HouseholdChoices } from "@/components/HouseholdChoices";
import { LogoHero } from "@/components/LogoHero";
import { AppText, Button } from "@/components/ui";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useSaveHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { signOut } from "@/lib/accountService";
import { HOUSEHOLDS, type Household } from "@/lib/household";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import React, { useState } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** The first thing a new account is asked, as it decides what the app shows. */
export function HouseholdQuestion({ onSaved }: { onSaved: (household: Household) => void }) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const offline = useIsOffline();
  const save = useSaveHousehold(onSaved);
  const { data: user } = useCurrentUser();
  const [leaving, setLeaving] = useState(false);

  /** The only way back from the first page: to another account. */
  const leave = async () => {
    setLeaving(true);
    const { error } = await signOut();
    setLeaving(false);
    if (error) alertFailed(t("settings.signOutError"));
  };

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
      <LogoHero />
      <AppText variant="headline" accessibilityRole="header">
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
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        <AppText variant="footnote" tone="secondary" numberOfLines={1} style={{ flex: 1 }}>
          {user?.email ? t("household.signedInAs", { email: user.email }) : ""}
        </AppText>
        <Button
          label={t("settings.signOut")}
          variant="ghost"
          size="sm"
          loading={leaving}
          disabled={leaving || save.isPending}
          onPress={() => void leave()}
        />
      </View>
    </ScrollView>
  );
}
