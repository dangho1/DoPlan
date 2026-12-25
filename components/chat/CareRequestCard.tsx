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
import React from "react";
import { Alert, View } from "react-native";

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
  nameOf,
}: {
  care: CareRequest;
  userId: string | undefined;
  /** Everyone in the chat. */
  memberIds: readonly string[];
  nameOf: (userId: string) => string;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const answerCare = useAnswerCareRequest();
  const kidOf = useKidChildIds();
  const mine = care.requested_by === userId;
  const others = memberIds.filter((id) => id !== care.requested_by);
  const { days, times } = describeRequestDays(getCareSpan(care.days));
  const view = getCareView(care, {
    userId,
    memberIds,
    kidOf,
    today: formatLocalDateKey(new Date()),
  });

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
        onError: () => Alert.alert(t("care.notSaved"), t("common.tryAgain")),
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
    cancelled: { icon: "close-circle", color: colors.inkSecondary, text: t("care.cancelled") },
    past: { icon: "time-outline", color: colors.inkSecondary, text: t("care.past") },
  }[view.state] as { icon: React.ComponentProps<typeof Ionicons>["name"]; color: string; text: string };
  const canAnswer = view.state === "open" && view.canAnswer;
  const saidNo = view.state === "open" && view.saidNo;

  return (
    <View style={{ gap: spacing.sm, minWidth: 220 }}>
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
