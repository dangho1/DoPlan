import { useSaveHousehold } from "@/hooks/useHousehold";
import { useDeclineHousehold, useHouseholdChanges } from "@/hooks/useHouseholdChanges";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";
import { ChildNames } from "./ChildNames";
import { AppText, Button, Card } from "./ui";

/** On Home when the other parent has changed to "we live together" and I still use the schedule. */
export function HouseholdAsk({ userId }: { userId: string | undefined }) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const offline = useIsOffline();
  const { toAnswer } = useHouseholdChanges(userId);
  const approve = useSaveHousehold();
  const decline = useDeclineHousehold();
  const [change] = toAnswer;
  if (!change) return null;
  const isSaving = approve.isPending || decline.isPending;

  return (
    <Card style={{ marginBottom: spacing.xl }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <Ionicons name="home-outline" size={24} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <AppText variant="callout" weight="600">
            {t("household.asks", { name: change.other.name || t("child.guardian") })}
          </AppText>
          <AppText variant="footnote" tone="secondary">
            {t("household.asksBody")}
          </AppText>
        </View>
      </View>
      <ChildNames userId={userId} items={change.children} style={{ marginTop: spacing.md }} />
      {offline || approve.isError || decline.isError ? (
        <AppText
          variant="footnote"
          tone={offline ? "secondary" : "danger"}
          style={{ marginTop: spacing.sm }}
        >
          {t(offline ? "start.offline" : "household.saveFailed")}
        </AppText>
      ) : null}
      <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
        <Button
          label={t("activities.decline")}
          variant="secondary"
          size="sm"
          style={{ flex: 1 }}
          loading={decline.isPending}
          disabled={offline || isSaving}
          onPress={() => decline.mutate(change.children.map(({ id }) => id))}
        />
        <Button
          label={t("activities.approve")}
          size="sm"
          style={{ flex: 1 }}
          loading={approve.isPending}
          disabled={offline || isSaving}
          onPress={() => approve.mutate("together")}
        />
      </View>
    </Card>
  );
}
