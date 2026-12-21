import { Alert, ScrollView, View } from "react-native";
import { AppText, Button } from "@/components/ui";
import { useApproveActivity } from "@/hooks/queries/useActivities";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { getLocale, useLanguage } from "@/lib/i18n";
import { nextOccurrence } from "@/lib/calendar/utils";
import { confirmClashes, fetchClashesForActivity } from "@/lib/calendar/clashesApi";
import type { CalendarEvent, RecurringActivity } from "@/lib/calendar/types";

type Item = Pick<CalendarEvent, "id" | "activity_name" | "user_id" | "approval_status" | "start_time" | "child_id">;
type Series = Item & Pick<RecurringActivity, "days_of_week" | "recurrence" | "recurrence_start">;

export function ActivityApprovals({ events = [], series, onApproved, childNames, maxHeight = 140 }: {
  events?: Item[];
  series: Series[];
  onApproved?: () => void;
  childNames?: Record<string, string>;
  /** `null` shows everything, for places that already scroll. */
  maxHeight?: number | null;
}) {
  const { data: user } = useCurrentUser();
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const pending: (Item | Series)[] = [...events, ...series].filter(item => item.approval_status === "pending");
  const approve = useApproveActivity();
  if (!pending.length || !user) return null;

  return (
    <ScrollView nestedScrollEnabled style={{ maxHeight: maxHeight ?? undefined, flexGrow: 0 }}>
      {pending.map(item => {
        const recurring = "days_of_week" in item;
        const date = recurring
          ? nextOccurrence(item, () => item.start_time)
          : new Date(item.start_time);
        const mine = item.user_id === user.id;
        return (
          <View key={item.id} style={{ flexDirection: "row", alignItems: "center",
            backgroundColor: colors.primarySoft, padding: spacing.md, gap: spacing.sm }}>
            <View style={{ flex: 1 }}>
              <AppText variant="callout">{[childNames?.[item.child_id], item.activity_name].filter(Boolean).join(" · ")}</AppText>
              <AppText variant="caption" tone="secondary">
                {[date?.toLocaleString(getLocale(), { dateStyle: "medium", timeStyle: "short" }),
                  recurring && t(item.recurrence === "monthly" ? "calendar.monthly" : item.recurrence === "biweekly" ? "calendar.biweekly" : "calendar.everyWeek"),
                  mine && t("activities.pendingApproval")].filter(Boolean).join(" · ")}
              </AppText>
            </View>
            {!mine && (["declined", "approved"] as const).map(decision => (
              <Button key={decision}
                label={t(decision === "approved" ? "activities.approve" : "activities.decline")}
                size="sm"
                variant={decision === "approved" ? "primary" : "secondary"}
                loading={approve.isPending && approve.variables?.id === item.id && approve.variables?.decision === decision}
                disabled={approve.isPending}
                onPress={async () => {
                  const table = recurring ? "recurring_activities" : "calendar_events";
                  // Warn before approving a double-booking (DOP-194).
                  if (decision === "approved" && !(await confirmClashes(
                    await fetchClashesForActivity(table, item.id), t("activities.approveAnyway"),
                  ))) return;
                  approve.mutate({ id: item.id, table, decision }, {
                    onSuccess: onApproved,
                    onError: () => Alert.alert(t("activities.saveFailed")),
                  });
                }} />
            ))}
          </View>
        );
      })}
    </ScrollView>
  );
}
