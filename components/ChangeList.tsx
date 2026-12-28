import { openTodos } from "@/components/TodoSwipe";
import { describeRange } from "@/components/calendar/requestText";
import { AppText, Card } from "@/components/ui";
import { useTheme } from "@/hooks/useTheme";
import { formatLocalDateKey, parseLocalDateInput } from "@/lib/calendar/utils";
import type { ChangeKind } from "@/lib/changeLevels";
import { groupByDay, type Change } from "@/lib/changes";
import { formatMoney } from "@/lib/currency";
import { getLocale, useLanguage } from "@/lib/i18n";
import { isNewAnswer } from "@/lib/sentTogether";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { hasDueDate } from "@/lib/todos";
import React from "react";
import { Pressable, View } from "react-native";

const ICONS: Record<ChangeKind, keyof typeof Ionicons.glyphMap> = {
  custody_schedule: "calendar-outline",
  custody_day: "swap-horizontal",
  activity: "flag-outline",
  expense: "wallet-outline",
  todo: "checkbox-outline",
};

/** What others have changed, day by day. A tap opens where it is. */
export function ChangeList({
  changes,
  seenBefore,
  childNames,
  personName,
  currencyOf,
}: {
  changes: readonly Change[];
  /** Undefined while it is read from the phone. */
  seenBefore: string | null | undefined;
  childNames: (ids: readonly string[]) => string;
  personName: (id: string | null) => string;
  currencyOf: (childId: string) => string;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const router = useRouter();

  const day = (value: Date | null) =>
    value?.toLocaleDateString(getLocale(), { weekday: "short", day: "numeric", month: "short" }) ?? "";
  const time = (value: Date) =>
    value.toLocaleTimeString(getLocale(), { hour: "2-digit", minute: "2-digit" });

  const heading = (key: string) => {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    if (key === formatLocalDateKey(new Date())) return t("changes.today");
    if (key === formatLocalDateKey(yesterday)) return t("changes.yesterday");
    return day(parseLocalDateInput(key));
  };

  const subjectOf = ({ kind, subject, days }: Change) =>
    kind === "custody_day"
      ? days && describeRange(days)
      : kind === "custody_schedule"
        ? t("changes.newSchedule")
        : subject;

  const detailOf = ({ kind, action, childIds, details }: Change) => {
    if (kind === "custody_day") {
      if (action === "removed") return t("changes.usualSchedule");
      const who = details.assigned_user_id
        ? personName(details.assigned_user_id)
        : details.assigned_label;
      return who ? t("changes.hasChild", { name: who }) : null;
    }
    if (kind === "expense") {
      return formatMoney(Number(details.amount ?? 0), currencyOf(childIds[0]), getLocale());
    }
    if (kind === "todo") {
      return details.due_date && hasDueDate({ due_date: details.due_date })
        ? t("changes.dueBy", { date: day(parseLocalDateInput(details.due_date)) })
        : null;
    }
    if (details.occurrence_date) {
      const date = day(parseLocalDateInput(details.occurrence_date));
      return details.is_cancelled ? t("changes.cancelledDay", { date }) : date;
    }
    // An event has a moment, a repeating activity only a time of day.
    if (details.is_cancelled && details.start_time?.includes("T")) {
      return t("changes.cancelledDay", { date: day(new Date(details.start_time)) });
    }
    return details.start_time?.includes("T")
      ? `${day(new Date(details.start_time))} ${time(new Date(details.start_time))}`
      : details.start_time?.slice(0, 5);
  };

  const open = ({ kind, childIds, days, details }: Change) => {
    const [childId] = childIds;
    if (kind === "todo") openTodos();
    else if (kind === "expense") router.push({ pathname: "/child/economics", params: { childId } });
    else {
      const date =
        days?.from ??
        details.occurrence_date ??
        (details.start_time?.includes("T")
          ? formatLocalDateKey(new Date(details.start_time))
          : undefined);
      router.push({ pathname: "/child/calendar", params: { childId, ...(date ? { date } : {}) } });
    }
  };

  return (
    <>
      {groupByDay(changes).map(({ day: key, changes: list }) => (
        <View key={key}>
          <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
            {heading(key)}
          </AppText>
          <Card padded={false}>
            {list.map((change, index) => (
              <Pressable
                key={change.id}
                accessibilityRole="button"
                onPress={() => open(change)}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: spacing.md,
                  paddingHorizontal: spacing.lg,
                  paddingVertical: spacing.md,
                  borderTopWidth: index > 0 ? 1 : 0,
                  borderTopColor: colors.line,
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <Ionicons
                  name={change.action === "removed" ? "trash-outline" : ICONS[change.kind]}
                  size={20}
                  color={colors.primary}
                />
                <View style={{ flex: 1 }}>
                  <AppText variant="callout" weight="600">
                    {[childNames(change.childIds), subjectOf(change)].filter(Boolean).join(" · ")}
                  </AppText>
                  <AppText variant="caption" tone="secondary">
                    {[
                      // Who has the child is changed, never added.
                      t(`changes.${change.kind === "custody_day" ? "changed" : change.action}`, {
                        name: personName(change.userId),
                      }),
                      detailOf(change),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </AppText>
                </View>
                {seenBefore !== undefined && isNewAnswer(change.createdAt, seenBefore) ? (
                  <View
                    accessibilityLabel={t("inbox.new")}
                    style={{
                      width: 9,
                      height: 9,
                      borderRadius: 5,
                      backgroundColor: colors.primary,
                    }}
                  />
                ) : null}
                <AppText variant="caption" tone="secondary">
                  {time(new Date(change.createdAt))}
                </AppText>
              </Pressable>
            ))}
          </Card>
        </View>
      ))}
    </>
  );
}
