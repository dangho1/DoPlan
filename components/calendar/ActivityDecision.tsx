import { alertNotSaved } from "@/lib/alertNotSaved";
import { useDeletedAccounts, useFormerPeople } from "@/hooks/queries/useFormerPeople";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { View } from "react-native";
import { AppText, Button } from "@/components/ui";
import { fetchPendingTogether, useApproveActivity } from "@/hooks/queries/useActivities";
import { useTheme } from "@/hooks/useTheme";
import { getLocale, useLanguage } from "@/lib/i18n";
import { shownNames } from "@/lib/names";
import { supabase } from "@/lib/supabase";
import { confirmClashes, describeClashes, fetchClashesForActivities } from "@/lib/calendar/clashesApi";
import { useQuery } from "@tanstack/react-query";

type Props = {
  id: string;
  table: "calendar_events" | "recurring_activities";
  authorId?: string | null;
  status?: string | null;
  decidedBy?: string | null;
  decidedAt?: string | null;
  currentUserId?: string | null;
  /** A guardian's name when the screen already knows it; else it is looked up. */
  nameFor?: (userId: string) => string | undefined;
  onDecided?: (decision: "approved" | "declined") => void;
  /** False for a child with an account of their own. */
  canDecide?: boolean;
};

/**
 * Who added an activity, and who approved or declined it (DOP-189). A guardian
 * other than the author answers a pending activity from here.
 */
export function ActivityDecision({
  id,
  table,
  authorId,
  status,
  decidedBy,
  decidedAt,
  currentUserId,
  nameFor,
  onDecided,
  canDecide = true,
}: Props) {
  const { t } = useLanguage();
  const { colors, spacing, radius } = useTheme();
  const decide = useApproveActivity();
  const formerPeople = useFormerPeople();
  const deleted = useDeletedAccounts();

  const people = [authorId, decidedBy].filter(
    (userId): userId is string => !!userId && userId !== currentUserId && !nameFor?.(userId),
  );
  const { data: profileNames } = useQuery({
    queryKey: ["guardianNames", [...people].sort().join(",")],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_profiles")
        .select("user_id, first_name, last_name, display_name")
        .in("user_id", people);
      if (error) throw error;
      // A plain object, not a Map: the query cache is saved to disk as JSON
      // and a Map comes back from it as an empty object.
      return Object.fromEntries(shownNames(data ?? []));
    },
    enabled: people.length > 0,
    staleTime: 5 * 60 * 1000,
  });

  const name = (userId: string | null | undefined) =>
    !userId
      ? undefined
      : userId === currentUserId
        ? t("custody.you")
        : nameFor?.(userId) || profileNames?.[userId] || formerPeople[userId] || t("child.guardian");

  const when = decidedAt
    ? new Date(decidedAt).toLocaleDateString(getLocale(), { day: "numeric", month: "short" })
    : null;
  // Whoever added it has deleted their account, so there is nobody to answer.
  const isLapsed = status === "pending" && !!authorId && deleted.includes(authorId);
  const isPending = status === "pending" && !isLapsed;
  const isDeclined = status === "declined";
  const canAnswer = canDecide && isPending && !!currentUserId && !!authorId && authorId !== currentUserId;

  const statusLine = isPending
    ? t("activities.waitingForAnswer")
    : isLapsed
    ? t("inbox.lapsed")
    : decidedBy
      ? t(isDeclined ? "activities.declinedBy" : "activities.approvedBy", { name: name(decidedBy) ?? "" })
      : isDeclined
        ? t("activities.declined")
        : null;

  // Tell whoever answers when it double-books the child (DOP-194).
  const { data: clashes = [] } = useQuery({
    queryKey: ["activityClashes", table, id],
    queryFn: async () => fetchClashesForActivities(table, await fetchPendingTogether(table, id)),
    enabled: isPending,
    // Holds Dates, which don't survive the JSON cache on disk.
    meta: { persist: false },
    staleTime: 30 * 1000,
  });

  const answer = async (decision: "approved" | "declined") => {
    if (
      decision === "approved" &&
      !(await confirmClashes(clashes, t("activities.approveAnyway")))
    ) {
      return;
    }
    decide.mutate(
      { id, table, decision },
      {
        onSuccess: () => onDecided?.(decision),
        onError: () => alertNotSaved(),
      },
    );
  };

  if (!authorId && !statusLine) return null;

  return (
    <View
      style={{
        gap: spacing.sm,
        padding: spacing.md,
        borderRadius: radius.md,
        backgroundColor: isDeclined ? colors.dangerSoft : isPending ? colors.warningSoft : colors.surfaceSunken,
      }}
    >
      {authorId ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <Ionicons name="person-outline" size={16} color={colors.inkSecondary} />
          <AppText variant="footnote" tone="secondary">
            {t("activities.createdBy", { name: name(authorId) ?? "" })}
          </AppText>
        </View>
      ) : null}
      {statusLine ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <Ionicons
            name={isPending || isLapsed ? "time-outline" : isDeclined ? "close-circle-outline" : "checkmark-circle-outline"}
            size={16}
            color={isLapsed ? colors.inkSecondary : isDeclined ? colors.danger : isPending ? colors.warning : colors.primary}
          />
          <AppText variant="footnote" weight="600" style={{ flexShrink: 1 }}>
            {[statusLine, !isPending && when].filter(Boolean).join(" · ")}
          </AppText>
        </View>
      ) : null}
      {isPending && clashes.length > 0 ? (
        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: spacing.sm }}>
          <Ionicons name="warning-outline" size={16} color={colors.danger} style={{ marginTop: 1 }} />
          <AppText variant="footnote" weight="600" style={{ flexShrink: 1, color: colors.danger }}>
            {t("activities.clashesWith", { list: describeClashes(clashes, ", ") })}
          </AppText>
        </View>
      ) : null}
      {isDeclined && authorId === currentUserId ? (
        <AppText variant="caption" tone="secondary">
          {t("activities.declinedHint")}
        </AppText>
      ) : null}
      {canAnswer ? (
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <Button
            label={t("activities.decline")}
            variant="secondary"
            size="sm"
            style={{ flex: 1 }}
            disabled={decide.isPending}
            onPress={() => void answer("declined")}
          />
          <Button
            label={t("activities.approve")}
            size="sm"
            style={{ flex: 1 }}
            loading={decide.isPending}
            onPress={() => void answer("approved")}
          />
        </View>
      ) : null}
    </View>
  );
}
