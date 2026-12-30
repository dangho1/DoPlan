import { useKeepHousehold } from "@/hooks/queries/useKeepHousehold";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import type { CustodyDrafts } from "@/lib/calendar/custodyPlan";
import { clashingHousehold } from "@/lib/householdProposal";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { ScheduleChanged } from "@/lib/scheduleTalk";
import React from "react";
import { View } from "react-native";
import { AppText, Button, showToast } from "./ui";

/**
 * Above a schedule to approve, for whoever has said that they need none: a yes
 * changes that answer too, so it is said before, with a way to stand by it.
 */
export function HouseholdNotice({
  userId,
  name,
  proposal,
  requestedBy,
  childIds,
  requestIds,
  disabled = false,
  onDone,
}: {
  userId: string | undefined;
  /** Whose schedule it is. */
  name: string;
  proposal: CustodyDrafts;
  requestedBy: string | null;
  childIds: string[];
  requestIds: string[];
  disabled?: boolean;
  /** The other parent has been asked instead. */
  onDone: () => void;
}) {
  const { t } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const offline = useIsOffline();
  const { household, mayHaveCustody } = useHousehold();
  const keep = useKeepHousehold(userId);
  const mine = clashingHousehold(household, proposal, requestedBy);
  // For a child who lives otherwise, a yes changes nothing for the rest.
  if (!mine || childIds.every(mayHaveCustody)) return null;

  return (
    <View
      style={{
        gap: spacing.sm,
        padding: spacing.md,
        marginBottom: spacing.lg,
        borderRadius: radius.lg,
        backgroundColor: colors.primarySoft,
      }}
    >
      <AppText variant="callout" weight="600">
        {t(mine === "together" ? "clash.askApart" : "clash.askShared")}
      </AppText>
      <AppText variant="footnote" tone="secondary">
        {t(mine === "together" ? "clash.togetherChanges" : "clash.aloneChanges")}
      </AppText>
      <Button
        label={t(mine === "together" ? "clash.noTogether" : "clash.noAlone")}
        variant="secondary"
        size="sm"
        style={{ backgroundColor: colors.surface }}
        loading={keep.isPending}
        disabled={disabled || offline || keep.isPending}
        onPress={() =>
          keep.mutate(
            { household: mine, childIds, requestIds },
            {
              onSuccess: () => {
                onDone();
                showToast(t("household.asked", { name }));
              },
              onError: (error) =>
                showToast(t(error instanceof ScheduleChanged ? "talk.changed" : "household.saveFailed")),
            },
          )
        }
      />
    </View>
  );
}
