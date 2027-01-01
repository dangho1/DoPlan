import { alertFailed } from "@/lib/alertNotSaved";
import { FADED } from "@/constants/theme";
import { CalendarSheet } from "@/components/calendar/CalendarSheet";
import { describeRequestDays } from "@/components/calendar/requestText";
import { AppText, Button } from "@/components/ui";
import {
  useAnswerCareRequest,
  type CareAnswer,
  type CareResult,
} from "@/hooks/queries/useCareRequests";
import { useKidChildIds } from "@/hooks/queries/useKids";
import { useTheme } from "@/hooks/useTheme";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { getCareSpan, getCareView, type CareRequest } from "@/lib/careRequests";
import { useLanguage } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Alert, Pressable, View } from "react-native";

const PROBLEMS: Partial<Record<CareResult, "care.taken" | "care.alreadyAsked" | "care.gone">> = {
  taken: "care.taken",
  already_asked: "care.alreadyAsked",
  not_allowed: "care.gone",
  not_found: "care.gone",
};

/** "Can you have DoDo Friday to Sunday?" inside a chat. It changes as it is answered. */
export function CareRequestCard({
  care,
  userId,
  memberIds,
  requesterDeleted,
  nameOf,
}: {
  care: CareRequest;
  userId: string | undefined;
  /** Everyone in the chat. */
  memberIds: readonly string[];
  /** Whoever asked has deleted their account, so nobody can answer. */
  requesterDeleted: boolean;
  nameOf: (userId: string) => string;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const answerCare = useAnswerCareRequest();
  const kidOf = useKidChildIds();
  const mine = care.requested_by === userId;
  const others = memberIds.filter((id) => id !== care.requested_by);
  const span = getCareSpan(care.days);
  const { days, times } = describeRequestDays(span);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const view = getCareView(care, {
    userId,
    memberIds,
    kidOf,
    today: formatLocalDateKey(new Date()),
  });

  const lapsed = view.state === "cancelled" && requesterDeleted;

  const answer = (value: CareAnswer) => {
    if (isOffline()) {
      Alert.alert(t("offline.needsInternet"), t("care.needsInternet"));
      return;
    }
    answerCare.mutate(
      { id: care.id, answer: value },
      {
        onSuccess: (result) => {
          const problem = PROBLEMS[result];
          if (problem) Alert.alert(t("care.notSaved"), t(problem));
        },
        onError: () => alertFailed(t("care.notSaved")),
      },
    );
  };

  const names = (ids: readonly string[]) => ids.map(nameOf).join(", ");
  const youHaveThem = care.accepted_by === userId;
  const name = care.accepted_by ? nameOf(care.accepted_by) : t("chat.unknown");
  const accepted = youHaveThem
    ? t("care.youHave", { child: care.child_names })
    : t("care.has", { name, child: care.child_names });
  const status = {
    open: { icon: "time-outline", color: colors.inkSecondary, text: t("care.open") },
    nobody: { icon: "close-circle", color: colors.danger, text: t("care.nobody") },
    accepted: { icon: "checkmark-circle", color: colors.success, text: accepted },
    waiting: {
      icon: "time-outline",
      color: colors.inkSecondary,
      text: `${accepted}. ${t("care.waiting")}`,
    },
    rejected: { icon: "close-circle", color: colors.danger, text: t("care.rejected") },
    cancelled: lapsed
      ? { icon: "time-outline", color: colors.inkSecondary, text: t("inbox.lapsed") }
      : { icon: "close-circle", color: colors.inkSecondary, text: t("care.cancelled") },
    past: { icon: "time-outline", color: colors.inkSecondary, text: t("care.past") },
  }[view.state] as { icon: React.ComponentProps<typeof Ionicons>["name"]; color: string; text: string };
  const canAnswer = view.state === "open" && view.canAnswer;
  const saidNo = view.state === "open" && view.saidNo;

  return (
    <View style={{ gap: spacing.sm, minWidth: 220, opacity: lapsed ? FADED : 1 }}>
      <View>
        <AppText variant="subhead">
          {!mine
            ? t("care.canYou", { child: care.child_names })
            : others.length === 1
              ? t("care.canName", { name: nameOf(others[0]), child: care.child_names })
              : t("care.whoCan", { child: care.child_names })}
        </AppText>
        <AppText variant="callout">{[days, times].filter(Boolean).join(" · ")}</AppText>
        {care.note ? (
          <AppText variant="footnote" tone="secondary">
            {care.note}
          </AppText>
        ) : null}
      </View>
      {view.state === "open" || view.state === "accepted" ? (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={() => setCalendarOpen(true)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Ionicons name="calendar-outline" size={16} color={colors.primary} />
          <AppText variant="footnote" weight="600" tone="primary">
            {t("care.seeCalendar")}
          </AppText>
        </Pressable>
      ) : null}
      <CalendarSheet
        visible={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        title={t("tab.calendar")}
        subtitle={`${care.child_names} · ${[days, times].filter(Boolean).join(" · ")}`}
        range={span.range}
      />
      {canAnswer && !saidNo ? null : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <Ionicons
            name={saidNo ? "close-circle" : status.icon}
            size={15}
            color={saidNo ? colors.inkSecondary : status.color}
          />
          <AppText
            variant="caption"
            style={{ color: saidNo ? colors.inkSecondary : status.color, flexShrink: 1 }}
          >
            {saidNo ? t("care.youSaidNo") : status.text}
          </AppText>
        </View>
      )}
      {view.state === "open" && mine && care.declined_by.length > 0 ? (
        <AppText variant="caption" tone="secondary">
          {t("care.cannot", { names: names(care.declined_by) })}
        </AppText>
      ) : null}
      {canAnswer ? (
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          {saidNo ? null : (
            <Button
              label={t("care.no")}
              size="sm"
              variant="secondary"
              style={{ flex: 1 }}
              disabled={answerCare.isPending}
              onPress={() => answer("no")}
            />
          )}
          <Button
            label={t(saidNo ? "care.yesAfterAll" : "care.yes")}
            size="sm"
            variant={saidNo ? "secondary" : "primary"}
            style={{ flex: 1 }}
            disabled={answerCare.isPending}
            onPress={() => answer("yes")}
          />
        </View>
      ) : null}
      {mine && (view.state === "open" || view.state === "nobody") ? (
        <Button
          label={t("payments.cancel")}
          size="sm"
          variant="secondary"
          disabled={answerCare.isPending}
          onPress={() => answer("cancel")}
        />
      ) : null}
    </View>
  );
}
