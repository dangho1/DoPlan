import { useIsKid } from "@/hooks/queries/useKids";
import { useDoubles } from "@/hooks/useDoubles";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import React from "react";
import { View } from "react-native";
import { AppText, Button, Card } from "./ui";

/**
 * On Home until it is answered: a child that both parents added, before they
 * were connected. The question also comes at once when an invite is accepted,
 * but is easily missed there.
 */
export function DoublesCard() {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const offline = useIsOffline();
  const isKid = useIsKid();
  const doubles = useDoubles();
  const [double] = doubles.left;
  if (isKid || !double) return null;

  return (
    <Card style={{ marginBottom: spacing.xl }}>
      <AppText variant="callout" weight="600">
        {doubles.titleOf(double)}
      </AppText>
      <AppText variant="footnote" tone="secondary" style={{ marginTop: spacing.xs }}>
        {doubles.bodyOf(double)}
      </AppText>
      <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
        <Button
          label={doubles.keepLabel(double)}
          variant="secondary"
          size="sm"
          style={{ flex: 1 }}
          disabled={offline || doubles.isPending}
          onPress={() => doubles.keep(double)}
        />
        {/* Asks once more, as it can't be undone. */}
        <Button
          label={t("invite.removeMine")}
          size="sm"
          style={{ flex: 1 }}
          disabled={offline || doubles.isPending}
          onPress={() => doubles.ask(double)}
        />
      </View>
    </Card>
  );
}
