import { OfflineBar } from "@/components/OfflineBar";
import { RequestReplySheet, type RequestReply } from "@/components/calendar/RequestReplySheet";
import {
  AppText,
  Button,
  Card,
  EmptyState,
  IconButton,
  Screen,
  ScreenHeader,
  Segmented,
  showToast,
} from "@/components/ui";
import { useRespondChildInvite } from "@/hooks/queries/useChildInvites";
import { useOverrideRequestActions } from "@/hooks/queries/useCustodyOverrideRequests";
import { useAcceptFriendRequest, useDenyFriendRequest } from "@/hooks/queries/useFriendships";
import { useInbox, useSendReminder } from "@/hooks/queries/useInbox";
import { useAnswerActivity } from "@/hooks/useAnswerActivity";
import { useTheme } from "@/hooks/useTheme";
import {
  canAskSomeoneElse,
  getCounteredRequest,
  getOverrideAssignee,
  peopleToAsk,
} from "@/lib/calendar/custodyRequests";
import { getEventRange } from "@/lib/calendar/eventDays";
import type { CustodyOverrideRequest } from "@/lib/calendar/types";
import { formatLocalDateKey, nextOccurrence, parseLocalDateInput } from "@/lib/calendar/utils";
import { getLocale, useLanguage } from "@/lib/i18n";
import { getReminderStatus, type ReminderKind } from "@/lib/reminders";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Tab = "toAnswer" | "waiting" | "answered";

type Item = {
  kind: ReminderKind;
  id: string;
  title: string;
  detail?: string;
  note?: string | null;
  createdAt: string | null;
  /** Who sent it, or who has to answer it. */
  who: string;
  actions?: React.ReactNode;
  /** A second row under the main answers. */
  moreActions?: React.ReactNode;
};

const INBOX_QUERIES = [
  "custodyOverrideRequests",
  "custodyScheduleProposals",
  "pendingActivities",
  "childInvites",
  "friendRequests",
  "sentRequests",
  "answeredRequests",
  "requestReminders",
];

const ICONS: Record<ReminderKind, keyof typeof Ionicons.glyphMap> = {
  custody_day: "swap-horizontal",
  custody_schedule: "calendar-outline",
  event: "flag-outline",
  activity: "repeat-outline",
  child_invite: "people-outline",
  friend: "person-add-outline",
};

/** Waiting this long is worth pointing out. */
const LONG_WAIT_DAYS = 3;

const shortDate = (value: Date) =>
  value.toLocaleDateString(getLocale(), { weekday: "short", day: "numeric", month: "short" });

/** What needs your answer, what others have not answered, and what they answered. */
export default function InboxScreen() {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();
  const inbox = useInbox();
  const { user, children, guardians, calendar, reminders } = inbox;

  const [chosenTab, setChosenTab] = useState<Tab | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [reply, setReply] = useState<RequestReply | null>(null);
  // Kept apart from `reply`, so the sheet has its content while it closes.
  const [replyOpen, setReplyOpen] = useState(false);

  const { answer: answerActivity, isPending: answeringActivity } = useAnswerActivity();
  const { decide, cancel } = useOverrideRequestActions();
  const respondInvite = useRespondChildInvite();
  const acceptFriend = useAcceptFriendRequest(user?.id);
  const denyFriend = useDenyFriendRequest(user?.id);
  const sendReminder = useSendReminder();
  const busy =
    answeringActivity ||
    decide.isPending ||
    cancel.isPending ||
    respondInvite.isPending ||
    acceptFriend.isPending ||
    denyFriend.isPending;

  const refresh = useCallback(
    () =>
      Promise.all(
        INBOX_QUERIES.map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
      ),
    [queryClient],
  );
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  // --- Texts ----------------------------------------------------------------

  const childName = (id: string | null) =>
    children.find((child) => child.id === id)?.name.trim() ?? "";
  const personName = (id: string | null) =>
    Object.values(guardians)
      .flat()
      .find((guardian) => guardian.userId === id)?.name || t("child.guardian");
  const othersFor = (childId: string) =>
    (guardians[childId] ?? [])
      .filter((guardian) => guardian.userId !== user?.id)
      .map((guardian) => guardian.name || t("child.guardian"))
      .join(", ");
  const failed = () => Alert.alert(t("common.tryAgain"));

  const timeText = (request: CustodyOverrideRequest) =>
    request.start_time && request.end_time
      ? `${request.start_time.slice(0, 5)}–${request.end_time.slice(0, 5)}`
      : t("custody.wholeDay");

  const allDayRequests = [
    ...calendar.incomingRequests,
    ...calendar.outgoingRequests,
    ...inbox.answeredDays,
  ];
  const today = formatLocalDateKey(new Date());

  const openReply = (next: RequestReply) => {
    setReply(next);
    setReplyOpen(true);
  };

  // The calendar sends you here with the request you want another time for.
  const { suggest } = useLocalSearchParams<{ suggest?: string }>();
  const suggested = suggest
    ? calendar.incomingRequests.find((request) => request.id === suggest && !request.is_removal)
    : undefined;
  useEffect(() => {
    if (!suggested) return;
    router.setParams({ suggest: undefined });
    setReply({ mode: "time", request: suggested, from: suggested });
    setReplyOpen(true);
  }, [suggested, router]);

  const smallButton = (label: string, onPress: () => void) => (
    <Button
      label={label}
      variant="secondary"
      size="sm"
      style={{ flex: 1 }}
      disabled={busy}
      onPress={onPress}
    />
  );
  const askSomeoneElse = (request: CustodyOverrideRequest, from = request) =>
    smallButton(t("inbox.askSomeoneElse"), () => openReply({ mode: "person", request, from }));

  const dayText = (request: CustodyOverrideRequest) => {
    const day = parseLocalDateInput(request.date.slice(0, 10));
    const child = childName(request.child_id);
    const assignee = getOverrideAssignee(request, personName);
    const times =
      request.start_time && request.end_time
        ? ` · ${request.start_time.slice(0, 5)}–${request.end_time.slice(0, 5)}`
        : "";
    return {
      title: [child, day ? shortDate(day) : request.date].filter(Boolean).join(" · "),
      detail: request.is_removal
        ? t("custody.requestRemoval", { child })
        : `${t("custody.requestAssignee", {
            child,
            who: assignee.kind === "none" ? t("custody.noOne") : assignee.name,
          })}${times}`,
      note: request.note,
    };
  };

  const moment = (value: Date) =>
    value.toLocaleString(getLocale(), { dateStyle: "medium", timeStyle: "short" });
  const activities = [
    ...calendar.pendingActivities.events.map((event) => {
      const range = getEventRange(event);
      return {
        row: event,
        kind: "event" as const,
        table: "calendar_events" as const,
        detail:
          moment(new Date(event.start_time)) +
          (range.from === range.to ? "" : ` – ${moment(new Date(event.end_time))}`),
      };
    }),
    ...calendar.pendingActivities.series.map((series) => {
      const next = nextOccurrence(series, () => series.start_time);
      return {
        row: series,
        kind: "activity" as const,
        table: "recurring_activities" as const,
        detail: [
          next && moment(next),
          t(
            series.recurrence === "monthly"
              ? "calendar.monthly"
              : series.recurrence === "biweekly"
                ? "calendar.biweekly"
                : "calendar.everyWeek",
          ),
        ]
          .filter(Boolean)
          .join(" · "),
      };
    }),
  ];
  const activityTitle = (row: { child_id: string; activity_name: string }) =>
    [childName(row.child_id), row.activity_name].filter(Boolean).join(" · ");

  const yesNo = (yes: string, no: string, onYes: () => void, onNo: () => void) => (
    <>
      <Button label={no} variant="secondary" size="sm" style={{ flex: 1 }} disabled={busy} onPress={onNo} />
      <Button label={yes} size="sm" style={{ flex: 1 }} disabled={busy} onPress={onYes} />
    </>
  );

  // --- The three lists ------------------------------------------------------

  const oldestFirst = (a: Item, b: Item) =>
    Date.parse(a.createdAt ?? "") - Date.parse(b.createdAt ?? "") || 0;

  const toAnswer: Item[] = [
    ...calendar.incomingRequests.map((request): Item => {
      const countered = getCounteredRequest(request, inbox.answeredDays);
      const text = dayText(request);
      return {
        kind: "custody_day",
        id: request.id,
        ...text,
        detail: countered
          ? [
              t("inbox.counterFrom", { name: personName(request.requested_by) }),
              text.detail,
              t(countered.requested_by === user?.id ? "inbox.youAsked" : "inbox.theyAsked", {
                time: timeText(countered),
              }),
            ].join("\n")
          : text.detail,
        createdAt: request.created_at,
        who: personName(request.requested_by),
        actions: yesNo(
          t("custody.approve"),
          t("custody.decline"),
          () => decide.mutate({ id: request.id, decision: "approved" }, { onError: failed }),
          () => decide.mutate({ id: request.id, decision: "rejected" }, { onError: failed }),
        ),
        moreActions: request.is_removal ? null : (
          <>
            {smallButton(t("inbox.suggestTime"), () =>
              openReply({ mode: "time", request, from: request }),
            )}
            {countered && countered.requested_by === user?.id && request.assigned_user_id !== user?.id
              ? askSomeoneElse(request, countered)
              : null}
          </>
        ),
      };
    }),
    ...calendar.proposals.map(
      (proposal): Item => ({
        kind: "custody_schedule",
        id: proposal.id,
        title: childName(proposal.child_id),
        detail: t("inbox.newSchedule"),
        createdAt: proposal.created_at,
        who: personName(proposal.requested_by),
        actions: (
          <Button
            label={t("calendar.review")}
            size="sm"
            style={{ flex: 1 }}
            onPress={() =>
              router.push({
                pathname: "/child/calendar",
                params: { childId: proposal.child_id, open: "custody" },
              })
            }
          />
        ),
      }),
    ),
    ...activities
      .filter(({ row }) => row.user_id !== user?.id)
      .map(
        ({ row, kind, table, detail }): Item => ({
          kind,
          id: row.id,
          title: activityTitle(row),
          detail,
          createdAt: row.created_at,
          who: personName(row.user_id),
          actions: yesNo(
            t("activities.approve"),
            t("activities.decline"),
            () => void answerActivity(row.id, table, "approved"),
            () => void answerActivity(row.id, table, "declined"),
          ),
        }),
      ),
    ...inbox.invites.map(
      (invite): Item => ({
        kind: "child_invite",
        id: invite.invite_id,
        title: invite.child_name,
        detail: t("home.invitedBody", { name: invite.child_name }),
        createdAt: invite.created_at,
        who: invite.inviter_name,
        actions: yesNo(
          t("messages.accept"),
          t("messages.decline"),
          () => respondInvite.mutate({ inviteId: invite.invite_id, accept: true }, { onError: failed }),
          () => respondInvite.mutate({ inviteId: invite.invite_id, accept: false }, { onError: failed }),
        ),
      }),
    ),
    ...inbox.friendRequests.map(
      (request): Item => ({
        kind: "friend",
        id: request.friendship_id,
        title: request.display_name || request.username || t("child.guardian"),
        detail: t("inbox.wantsToBeFriend"),
        createdAt: request.created_at,
        who: request.display_name || request.username || "",
        actions: yesNo(
          t("messages.accept"),
          t("messages.decline"),
          () => acceptFriend.mutate(request.friendship_id, { onError: failed }),
          () => denyFriend.mutate(request.friendship_id, { onError: failed }),
        ),
      }),
    ),
  ].sort(oldestFirst);

  const waiting: Item[] = [
    ...calendar.outgoingRequests.map(
      (request): Item => ({
        kind: "custody_day",
        id: request.id,
        ...dayText(request),
        createdAt: request.created_at,
        who: othersFor(request.child_id),
        actions: (
          <Button
            label={t("inbox.withdraw")}
            variant="secondary"
            size="sm"
            style={{ flex: 1 }}
            disabled={busy}
            onPress={() => cancel.mutate(request.id, { onError: failed })}
          />
        ),
        moreActions: canAskSomeoneElse(request, allDayRequests, user?.id, today)
          ? askSomeoneElse(request)
          : null,
      }),
    ),
    ...calendar.sentProposals.map(
      (proposal): Item => ({
        kind: "custody_schedule",
        id: proposal.id,
        title: childName(proposal.child_id),
        detail: t("inbox.newSchedule"),
        createdAt: proposal.created_at,
        who: othersFor(proposal.child_id),
      }),
    ),
    ...activities
      .filter(({ row }) => row.user_id === user?.id)
      .map(
        ({ row, kind, detail }): Item => ({
          kind,
          id: row.id,
          title: activityTitle(row),
          detail,
          createdAt: row.created_at,
          who: othersFor(row.child_id),
        }),
      ),
    ...inbox.sentInvites.map(
      (invite): Item => ({
        kind: "child_invite",
        id: invite.id,
        title: childName(invite.child_id),
        detail: t("inbox.inviteSent"),
        createdAt: invite.created_at,
        who: invite.email,
      }),
    ),
    ...inbox.sentFriendRequests.map(
      (request): Item => ({
        kind: "friend",
        id: request.friendship_id,
        title: request.display_name || request.username || "",
        createdAt: request.created_at,
        who: request.display_name || request.username || "",
      }),
    ),
  ].sort(oldestFirst);

  const tab: Tab =
    chosenTab ?? (toAnswer.length > 0 || waiting.length === 0 ? "toAnswer" : "waiting");

  const remind = (item: Item) =>
    sendReminder.mutate(
      { kind: item.kind, id: item.id },
      {
        onSuccess: (result) => {
          if (result === "sent") showToast(t("inbox.reminderSent"));
          else if (result === "unavailable") {
            Alert.alert(t("inbox.reminderUnavailable"), t("inbox.reminderUnavailableBody"));
          } else if (result === "too_soon") Alert.alert(t("inbox.reminderTooSoon"));
          else {
            Alert.alert(t("inbox.alreadyAnswered"));
            void refresh();
          }
        },
        onError: failed,
      },
    );

  const ago = (days: number) =>
    days === 0
      ? t("inbox.sentToday")
      : days === 1
        ? t("inbox.sentYesterday")
        : t("inbox.sentDaysAgo", { count: String(days) });

  const renderItem = (item: Item, mine: boolean) => {
    const remindedAt = reminders[`${item.kind}:${item.id}`];
    const status = item.createdAt ? getReminderStatus(item.createdAt, remindedAt, new Date()) : null;
    const long = !!status && status.waitedDays >= LONG_WAIT_DAYS;
    return (
      <RequestCard
        key={`${item.kind}-${item.id}`}
        icon={ICONS[item.kind]}
        type={t(`inbox.kind.${item.kind}`)}
        title={item.title}
        detail={item.detail}
        note={item.note}
        meta={[
          item.who && t(mine ? "inbox.waitingFor" : "inbox.from", { name: item.who }),
          status && ago(status.waitedDays),
        ]
          .filter(Boolean)
          .join(" · ")}
        warn={long}
        extra={
          remindedAt
            ? t(mine ? "inbox.remindedOn" : "inbox.remindsYou", { date: shortDate(new Date(remindedAt)) })
            : undefined
        }
        moreActions={item.moreActions}
      >
        {item.actions}
        {mine ? (
          status && !status.canRemind ? (
            <AppText variant="caption" tone="muted" style={{ flex: 1, alignSelf: "center" }}>
              {t("inbox.remindFrom", {
                time: status.nextAt.toLocaleString(getLocale(), {
                  weekday: "short",
                  hour: "2-digit",
                  minute: "2-digit",
                }),
              })}
            </AppText>
          ) : (
            <Button
              label={t("inbox.remind")}
              icon="notifications-outline"
              size="sm"
              style={{ flex: 1 }}
              loading={sendReminder.isPending && sendReminder.variables?.id === item.id}
              disabled={sendReminder.isPending}
              onPress={() => remind(item)}
            />
          )
        ) : null}
      </RequestCard>
    );
  };

  const answeredTitle = (item: (typeof inbox.answered)[number]) => {
    const day = item.kind === "custody_day" ? parseLocalDateInput(item.subject.slice(0, 10)) : null;
    return [childName(item.childId), day ? shortDate(day) : item.subject].filter(Boolean).join(" · ");
  };

  const empty = (icon: keyof typeof Ionicons.glyphMap, title: string, message?: string) => (
    <EmptyState icon={icon} title={title} message={message} />
  );

  return (
    <Screen>
      <ScreenHeader
        title={t("inbox.title")}
        showBack
        backFallback="/(tabs)"
        hideBell
        right={
          <IconButton
            icon="settings-outline"
            label={t("settings.notifications")}
            onPress={() => router.push("/notifications")}
          />
        }
      />
      <OfflineBar />
      <View style={{ paddingHorizontal: spacing.xl, marginBottom: spacing.md }}>
        <Segmented
          value={tab}
          onChange={setChosenTab}
          options={[
            { value: "toAnswer", label: t("inbox.toAnswer"), count: toAnswer.length },
            { value: "waiting", label: t("inbox.waiting"), count: waiting.length },
            { value: "answered", label: t("inbox.answered") },
          ]}
        />
      </View>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.xl,
          paddingBottom: insets.bottom + spacing.xxl,
          gap: spacing.md,
          maxWidth: 760,
          width: "100%",
          alignSelf: "center",
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void refresh().finally(() => setRefreshing(false));
            }}
          />
        }
      >
        <AppText variant="footnote" tone="secondary">
          {t(`inbox.${tab}Hint`)}
        </AppText>
        {tab === "toAnswer"
          ? toAnswer.length > 0
            ? toAnswer.map((item) => renderItem(item, false))
            : empty("checkmark-circle-outline", t("inbox.toAnswerEmpty"))
          : tab === "waiting"
            ? waiting.length > 0
              ? waiting.map((item) => renderItem(item, true))
              : empty("checkmark-circle-outline", t("inbox.waitingEmpty"))
            : inbox.answered.length > 0
              ? inbox.answered.map((item) => {
                  const request =
                    item.kind === "custody_day"
                      ? inbox.answeredDays.find((day) => day.id === item.id)
                      : undefined;
                  const countered =
                    !!request &&
                    allDayRequests.some(
                      (other) => getCounteredRequest(other, [request])?.id === request.id,
                    );
                  return (
                    <RequestCard
                      key={`${item.kind}-${item.id}`}
                      icon={ICONS[item.kind]}
                      type={t(`inbox.kind.${item.kind}`)}
                      title={answeredTitle(item)}
                      detail={request ? dayText(request).detail : undefined}
                      meta={[
                        item.answeredBy && item.kind !== "child_invite" && personName(item.answeredBy),
                        shortDate(new Date(item.answeredAt)),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      result={item.approved ? "approved" : countered ? "countered" : "declined"}
                      moreActions={
                        request && canAskSomeoneElse(request, allDayRequests, user?.id, today)
                          ? askSomeoneElse(request)
                          : null
                      }
                    />
                  );
                })
              : empty("mail-outline", t("inbox.answeredEmpty"))}
      </ScrollView>
      {reply && user ? (
        <RequestReplySheet
          key={`${reply.mode}-${reply.request.id}`}
          reply={reply}
          visible={replyOpen}
          onClose={() => setReplyOpen(false)}
          userId={user.id}
          childName={childName(reply.request.child_id)}
          summary={`${dayText(reply.from).title} · ${timeText(reply.from)}`}
          people={peopleToAsk(guardians[reply.request.child_id] ?? [], [
            user.id,
            reply.request.assigned_user_id,
            reply.request.requested_by,
            reply.request.reviewed_by ??
              inbox.answeredDays.find((day) => day.id === reply.request.id)?.reviewed_by,
          ])}
          approvers={othersFor(reply.request.child_id)}
        />
      ) : null}
    </Screen>
  );
}

function RequestCard({
  icon,
  type,
  title,
  detail,
  note,
  meta,
  warn = false,
  extra,
  result,
  moreActions,
  children,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  type: string;
  title: string;
  detail?: string;
  note?: string | null;
  meta: string;
  /** It has waited for long. */
  warn?: boolean;
  extra?: string;
  result?: "approved" | "declined" | "countered";
  moreActions?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const [resultIcon, resultText, resultColor, resultSoft] =
    result === "approved"
      ? (["checkmark", "inbox.yes", colors.success, colors.successSoft] as const)
      : result === "countered"
        ? (["time-outline", "inbox.countered", colors.primary, colors.primarySoft] as const)
        : (["close", "inbox.no", colors.danger, colors.dangerSoft] as const);
  const hasActions = React.Children.toArray(children).length > 0;

  return (
    <Card>
      <View style={{ flexDirection: "row", gap: spacing.md }}>
        <View
          style={{
            width: 40,
            height: 40,
            borderRadius: 20,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.primarySoft,
          }}
        >
          <Ionicons name={icon} size={20} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="caption" tone="secondary">
            {type}
          </AppText>
          <AppText variant="callout" weight="600">
            {title}
          </AppText>
          {detail ? <AppText variant="footnote">{detail}</AppText> : null}
          {note ? (
            <AppText variant="footnote" tone="secondary">
              “{note}”
            </AppText>
          ) : null}
          <AppText
            variant="caption"
            tone="secondary"
            style={[{ marginTop: 4 }, warn && { color: colors.warning }]}
          >
            {meta}
          </AppText>
          {extra ? (
            <AppText variant="caption" tone="secondary">
              {extra}
            </AppText>
          ) : null}
        </View>
        {result ? (
          <View
            style={{
              alignSelf: "flex-start",
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              paddingHorizontal: spacing.sm,
              paddingVertical: 4,
              borderRadius: 999,
              backgroundColor: resultSoft,
            }}
          >
            <Ionicons
              name={resultIcon}
              size={14}
              color={resultColor}
            />
            <AppText variant="caption" style={{ color: resultColor }}>
              {t(resultText)}
            </AppText>
          </View>
        ) : null}
      </View>
      {hasActions ? (
        <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
          {children}
        </View>
      ) : null}
      {moreActions ? (
        <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm }}>
          {moreActions}
        </View>
      ) : null}
    </Card>
  );
}
