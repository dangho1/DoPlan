import { alertNotSaved } from "@/lib/alertNotSaved";
import { PageTip } from "@/components/PageTip";
import { FADED } from "@/constants/theme";
import { useFormerPeople } from "@/hooks/queries/useFormerPeople";
import { PaymentActions } from "@/components/payments/PaymentActions";
import { ChangeList } from "@/components/ChangeList";
import { OfflineBar } from "@/components/OfflineBar";
import { ChildCalendarSheets } from "@/components/calendar/ChildCalendarSheets";
import { describeRequestDays } from "@/components/calendar/requestText";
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
import type { ExpenseSettlement } from "@/hooks/queries/useExpenses";
import { useAcceptFriendRequest, useDenyFriendRequest } from "@/hooks/queries/useFriendships";
import {
  countNewAnswers,
  countNewChanges,
  useInbox,
  useMarkSeen,
  useSeenAt,
  useSendReminder,
  type InboxKind,
} from "@/hooks/queries/useInbox";
import { useAnswerActivity } from "@/hooks/useAnswerActivity";
import { describeSchedule } from "@/components/calendar/ScheduleInWords";
import type { CustodyDrafts } from "@/lib/calendar/custodyPlan";
import { HOUSEHOLD_ASKS, HOUSEHOLD_SENT, HouseholdAnswer } from "@/components/HouseholdAsk";
import { HOUSEHOLD_TEXT } from "@/components/HouseholdChoices";
import { forgetCalmNotices } from "@/lib/calmNotices";
import { fullReasonOf } from "@/lib/guardianLimit";
import { householdProposalOf } from "@/lib/householdProposal";
import { tellInvitedFull } from "@/lib/tellFull";
import { useSeenTip } from "@/hooks/queries/useSeenTip";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { useTheme } from "@/hooks/useTheme";
import {
  groupOverrideRequests,
  canAskSomeoneElse,
  getCounteredRequest,
  getOverrideAssignee,
  peopleToAsk,
  type OverrideRequestGroup,
} from "@/lib/calendar/custodyRequests";
import { getEventRange } from "@/lib/calendar/eventDays";
import { formatLocalDateKey, nextOccurrence, parseLocalDateInput } from "@/lib/calendar/utils";
import { DEFAULT_CURRENCY, formatMoney } from "@/lib/currency";
import { getLocale, useLanguage } from "@/lib/i18n";
import { ScheduleAnswerSheet } from "@/components/ScheduleAnswerSheet";
import { useJoinedInvites } from "@/hooks/queries/useJoinedInvites";
import { useScheduleTalks, type ScheduleTalk } from "@/hooks/queries/useScheduleTalks";
import { activityKey, groupSentTogether, isNewAnswer } from "@/lib/sentTogether";
import { getReminderStatus } from "@/lib/reminders";
import { getPaymentChildren, isPaymentToAnswer } from "@/lib/settleUp";
import { Ionicons } from "@expo/vector-icons";
import { useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import { Alert, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

type Tab = "toAnswer" | "waiting" | "answered" | "changes";

type Item = {
  kind: InboxKind;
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
  /** Whoever asked deleted their account, so it cannot be answered. */
  lapsed?: boolean;
};

const INBOX_QUERIES = [
  "lapsedRequests",
  "custodyOverrideRequests",
  "custodyScheduleProposals",
  "pendingActivities",
  "childInvites",
  "friendRequests",
  "sentRequests",
  "answeredRequests",
  "requestReminders",
  "expenseSettlements",
  "changes",
];

const ICONS: Record<InboxKind, keyof typeof Ionicons.glyphMap> = {
  custody_day: "swap-horizontal",
  custody_schedule: "calendar-outline",
  event: "flag-outline",
  activity: "repeat-outline",
  child_invite: "people-outline",
  friend: "person-add-outline",
  payment: "wallet-outline",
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
  const formerPeople = useFormerPeople();

  const [chosenTab, setChosenTab] = useState<Tab | null>(null);
  const [reply, setReply] = useState<RequestReply | null>(null);
  // Kept apart from `reply`, so the sheet has its content while it closes.
  const [replyOpen, setReplyOpen] = useState(false);

  const talks = useScheduleTalks(user?.id);
  const { joined } = useJoinedInvites(user?.id);
  const [talkOpen, setTalkOpen] = useState<ScheduleTalk | null>(null);
  /** The proposed schedule being looked at. */
  const [schedule, setSchedule] = useState<{ key: number; childId: string; date: Date } | null>(
    null,
  );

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
        INBOX_QUERIES.map((key) =>
          // What is already on its way is new enough.
          queryClient.invalidateQueries({ queryKey: [key] }, { cancelRefetch: false }),
        ),
      ),
    [queryClient],
  );
  const pull = usePullToRefresh(refresh);
  useFocusEffect(
    useCallback(() => {
      void refresh();
      if (user?.id) void forgetCalmNotices(user.id);
    }, [refresh, user?.id]),
  );

  // --- Texts ----------------------------------------------------------------

  const childName = (id: string | null) =>
    children.find((child) => child.id === id)?.name.trim() ?? "";
  const personName = (id: string | null) =>
    Object.values(guardians)
      .flat()
      .find((guardian) => guardian.userId === id)?.name ||
    (id && formerPeople[id]) ||
    t("child.guardian");
  const childNames = (ids: readonly string[]) => ids.map(childName).filter(Boolean).join(", ");
  const othersFor = (childIds: readonly string[]) =>
    [
      ...new Map(
        childIds
          .flatMap((id) => guardians[id] ?? [])
          .filter((guardian) => guardian.userId !== user?.id)
          .map((guardian) => [guardian.userId, guardian.name || t("child.guardian")]),
      ).values(),
    ].join(", ");
  /** What a proposal is about, said the same way wherever it is listed. */
  const scheduleText = (
    proposal: { proposed_schedules: unknown; requested_by: string | null },
    today?: Date,
  ) => {
    const household = householdProposalOf(proposal);
    const mine = proposal.requested_by === user?.id;
    if (household) {
      const name = personName(proposal.requested_by);
      return mine
        ? [
            ...(household === "leave" ? [] : [t(HOUSEHOLD_TEXT[household].label)]),
            t(HOUSEHOLD_SENT[household]),
          ].join("\n")
        : [
            t(HOUSEHOLD_ASKS[household].title, { name }),
            t(HOUSEHOLD_ASKS[household].body, { name }),
          ].join("\n");
    }
    const words = describeSchedule(
      (proposal.proposed_schedules ?? {}) as CustodyDrafts,
      personName,
      user?.id,
      t,
      today,
    );
    return words ? `${words.title}\n${words.body}` : t("inbox.newSchedule");
  };
  const failed = () => alertNotSaved();

  const timeText = (group: OverrideRequestGroup) => {
    const { days, times } = describeRequestDays(group);
    if (times) return times;
    if (group.times) return days;
    return t(group.range.from === group.range.to ? "custody.wholeDay" : "custody.wholeDays");
  };

  const { answered, answeredGroups, dayRequests: allDayRequests } = inbox;
  const counteredBy = (group: OverrideRequestGroup) => {
    const answered = getCounteredRequest(group.requests[0], inbox.answeredDays);
    return answered && answeredGroups.find(({ requests }) => requests.includes(answered));
  };
  const canPassOn = (group: OverrideRequestGroup) =>
    group.requests.every((request) =>
      canAskSomeoneElse(request, allDayRequests, user?.id, today),
    );
  const idsOf = (group: OverrideRequestGroup) => group.requests.map((request) => request.id);
  const today = formatLocalDateKey(new Date());

  const openReply = (next: RequestReply) => {
    setReply(next);
    setReplyOpen(true);
  };

  // The calendar sends you here with the request you want another time for.
  const { suggest } = useLocalSearchParams<{ suggest?: string }>();
  const suggested = suggest
    ? calendar.incomingRequests.find((group) =>
        group.requests.some((request) => request.id === suggest && !request.is_removal),
      )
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
  const askSomeoneElse = (request: OverrideRequestGroup, from = request) =>
    smallButton(t("inbox.askSomeoneElse"), () => openReply({ mode: "person", request, from }));

  const dayText = (group: OverrideRequestGroup) => {
    const [request] = group.requests;
    const child = childNames(group.childIds);
    const assignee = getOverrideAssignee(request, personName);
    const { days, times } = describeRequestDays(group);
    return {
      title: [child, days].filter(Boolean).join(" · "),
      detail: request.is_removal
        ? t("custody.requestRemoval", { child })
        : `${t("custody.requestAssignee", {
            child,
            who: assignee.kind === "none" ? t("custody.noOne") : assignee.name,
          })}${times ? ` · ${times}` : ""}`,
      note: request.note,
    };
  };

  const moment = (value: Date) =>
    value.toLocaleString(getLocale(), { dateStyle: "medium", timeStyle: "short" });
  const describeActivities = ({ events, series }: typeof calendar.pendingActivities) => [
    ...groupSentTogether(events, activityKey).map((rows) => {
      const [event] = rows;
      const range = getEventRange(event);
      return {
        row: event,
        childIds: rows.map((row) => row.child_id),
        kind: "event" as const,
        table: "calendar_events" as const,
        detail:
          moment(new Date(event.start_time)) +
          (range.from === range.to ? "" : ` – ${moment(new Date(event.end_time))}`),
      };
    }),
    ...groupSentTogether(series, activityKey).map((rows) => {
      const [activity] = rows;
      const next = nextOccurrence(activity, () => activity.start_time);
      return {
        row: activity,
        childIds: rows.map((row) => row.child_id),
        kind: "activity" as const,
        table: "recurring_activities" as const,
        detail: [
          next && moment(next),
          t(
            activity.recurrence === "monthly"
              ? "calendar.monthly"
              : activity.recurrence === "biweekly"
                ? "calendar.biweekly"
                : "calendar.everyWeek",
          ),
        ]
          .filter(Boolean)
          .join(" · "),
      };
    }),
  ];
  const activities = describeActivities(calendar.pendingActivities);
  const activityTitle = (childIds: string[], name: string) =>
    [childNames(childIds), name].filter(Boolean).join(" · ");

  const yesNo = (yes: string, no: string, onYes: () => void, onNo: () => void) => (
    <>
      <Button label={no} variant="secondary" size="sm" style={{ flex: 1 }} disabled={busy} onPress={onNo} />
      <Button label={yes} size="sm" style={{ flex: 1 }} disabled={busy} onPress={onYes} />
    </>
  );

  const paymentCurrency = (payment: ExpenseSettlement) =>
    payment.currency ??
    children.find((child) => child.id === getPaymentChildren(payment)[0])?.currency ??
    DEFAULT_CURRENCY;
  const paymentTitle = (payment: ExpenseSettlement) =>
    [
      formatMoney(payment.amount, paymentCurrency(payment), getLocale()),
      payment.note,
      getPaymentChildren(payment).map(childName).join(", "),
    ]
      .filter(Boolean)
      .join(" · ");
  const paymentItem = (payment: ExpenseSettlement): Item => {
    const mine = payment.from_user_id === user?.id;
    const who = personName(mine ? payment.to_user_id : payment.from_user_id);
    return {
      kind: "payment",
      id: payment.id,
      title: paymentTitle(payment),
      detail: isPaymentToAnswer(payment, user?.id)
        ? t("payments.asksYou", { name: who })
        : t("payments.requested"),
      createdAt: payment.created_at,
      who,
      actions: (
        <View style={{ flex: 1 }}>
          <PaymentActions
            payment={payment}
            userId={user?.id}
            currency={paymentCurrency(payment)}
            otherName={who}
          />
        </View>
      ),
    };
  };

  // --- The three lists ------------------------------------------------------

  const oldestFirst = (a: Item, b: Item) =>
    Date.parse(a.createdAt ?? "") - Date.parse(b.createdAt ?? "") || 0;

  const toAnswer: Item[] = [
    ...calendar.incomingRequests.map((group): Item => {
      const [request] = group.requests;
      const countered = counteredBy(group);
      const text = dayText(group);
      return {
        kind: "custody_day",
        id: request.id,
        ...text,
        detail: countered
          ? [
              t("inbox.counterFrom", { name: personName(request.requested_by) }),
              text.detail,
              t(countered.requests[0].requested_by === user?.id ? "inbox.youAsked" : "inbox.theyAsked", {
                time: timeText(countered),
              }),
            ].join("\n")
          : text.detail,
        createdAt: request.created_at,
        who: personName(request.requested_by),
        actions: yesNo(
          t("custody.approve"),
          t("custody.decline"),
          () => decide.mutate({ ids: idsOf(group), decision: "approved" }, { onError: failed }),
          () => decide.mutate({ ids: idsOf(group), decision: "rejected" }, { onError: failed }),
        ),
        moreActions: request.is_removal ? null : (
          <>
            {smallButton(t("inbox.suggestTime"), () =>
              openReply({ mode: "time", request: group, from: group }),
            )}
            {countered?.requests[0].requested_by === user?.id && request.assigned_user_id !== user?.id
              ? askSomeoneElse(group, countered)
              : null}
          </>
        ),
      };
    }),
    ...calendar.proposals.flatMap((proposal): Item | [] => {
      const talk = talks.find(({ requestIds }) => requestIds.includes(proposal.id));
      // The same schedule for several children is one question.
      if (talk && talk.requestIds[0] !== proposal.id) return [];
      const household = householdProposalOf(proposal);
      const name = personName(proposal.requested_by);
      return {
        kind: "custody_schedule",
        id: proposal.id,
        title: talk
          ? [
              ...talk.children.map((child) => child.name),
              ...(joined[talk.key] ?? []).map((invite) => invite.child_name.trim()),
            ].join(", ")
          : childName(proposal.child_id),
        detail: scheduleText(proposal),
        createdAt: proposal.created_at,
        who: name,
        actions: talk && household ? (
          <HouseholdAnswer userId={user?.id} talk={talk} />
        ) : (
          <Button
            label={t("calendar.review")}
            size="sm"
            style={{ flex: 1 }}
            onPress={() =>
              talk
                ? setTalkOpen(talk)
                : setSchedule((opened) => ({
                    key: (opened?.key ?? 0) + 1,
                    childId: proposal.child_id,
                    date: new Date(),
                  }))
            }
          />
        ),
      };
    }),
    ...activities
      .filter(({ row }) => row.user_id !== user?.id)
      .map(
        ({ row, childIds, kind, table, detail }): Item => ({
          kind,
          id: row.id,
          title: activityTitle(childIds, row.activity_name),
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
          () => respondInvite.mutate({ inviteId: invite.invite_id, accept: true }, {
            onError: (failure) => {
              const reason = fullReasonOf(failure);
              if (reason) tellInvitedFull(reason);
              else failed();
            },
          }),
          () => respondInvite.mutate({ inviteId: invite.invite_id, accept: false }, { onError: failed }),
        ),
      }),
    ),
    ...inbox.payments
      .filter((payment) => isPaymentToAnswer(payment, user?.id))
      .map(paymentItem),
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
      (group): Item => ({
        kind: "custody_day",
        id: group.id,
        ...dayText(group),
        createdAt: group.requests[0].created_at,
        who: othersFor(group.childIds),
        actions: (
          <Button
            label={t("inbox.withdraw")}
            variant="secondary"
            size="sm"
            style={{ flex: 1 }}
            disabled={busy}
            onPress={() => cancel.mutate(idsOf(group), { onError: failed })}
          />
        ),
        moreActions: canPassOn(group) ? askSomeoneElse(group) : null,
      }),
    ),
    ...calendar.sentProposals.map(
      (proposal): Item => ({
        kind: "custody_schedule",
        id: proposal.id,
        title: childName(proposal.child_id),
        detail: scheduleText(proposal),
        createdAt: proposal.created_at,
        who: othersFor([proposal.child_id]),
      }),
    ),
    ...activities
      .filter(({ row }) => row.user_id === user?.id)
      .map(
        ({ row, childIds, kind, detail }): Item => ({
          kind,
          id: row.id,
          title: activityTitle(childIds, row.activity_name),
          detail,
          createdAt: row.created_at,
          who: othersFor(childIds),
        }),
      ),
    ...inbox.payments
      .filter((payment) => !isPaymentToAnswer(payment, user?.id))
      .map(paymentItem),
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

  // Kept to be seen, under what can be answered.
  const lapsed: Item[] = [
    ...groupOverrideRequests(inbox.lapsed.days).map(
      (group): Item => ({
        kind: "custody_day",
        id: group.id,
        ...dayText(group),
        createdAt: group.requests[0].created_at,
        who: personName(group.requests[0].requested_by),
      }),
    ),
    ...inbox.lapsed.schedules.map(
      (proposal): Item => ({
        kind: "custody_schedule",
        id: proposal.id,
        title: childName(proposal.child_id),
        detail: scheduleText(proposal),
        createdAt: proposal.created_at,
        who: personName(proposal.requested_by),
      }),
    ),
    ...describeActivities(calendar.lapsedActivities).map(
      ({ row, childIds, kind, detail }): Item => ({
        kind,
        id: row.id,
        title: activityTitle(childIds, row.activity_name),
        detail,
        createdAt: row.created_at,
        who: personName(row.user_id),
      }),
    ),
    ...inbox.lapsedPayments.map((payment): Item => ({ ...paymentItem(payment), actions: null })),
  ]
    .map((item) => ({ ...item, lapsed: true }))
    .sort((a, b) => oldestFirst(b, a));

  // What was new when the page was opened stays marked until it is left.
  const { data: seenAt } = useSeenAt("answers", user?.id);
  // It says what the tabs are, so they need not say it too.
  const { data: seenTip } = useSeenTip("inbox", user?.id);
  const markSeen = useMarkSeen("answers", user?.id);
  const [seenBefore, setSeenBefore] = useState<string | null>();
  if (seenBefore === undefined && seenAt !== undefined) setSeenBefore(seenAt);
  const newAnswers = countNewAnswers(answered, seenAt);

  const { data: changesSeenAt } = useSeenAt("changes", user?.id);
  const markChangesSeen = useMarkSeen("changes", user?.id);
  const [changesSeenBefore, setChangesSeenBefore] = useState<string | null>();
  if (changesSeenBefore === undefined && changesSeenAt !== undefined) {
    setChangesSeenBefore(changesSeenAt);
  }
  const newChanges = countNewChanges(inbox.changes, changesSeenAt);

  const tab: Tab =
    chosenTab ??
    (toAnswer.length > 0
      ? "toAnswer"
      : newAnswers > 0
        ? "answered"
        : newChanges > 0
          ? "changes"
          : waiting.length > 0
          ? "waiting"
          : "toAnswer");

  const newestAnswer = answered[0]?.answeredAt;
  useEffect(() => {
    if (tab !== "answered" || !newestAnswer || seenAt === undefined) return;
    // Stay here when nothing is new any more.
    setChosenTab("answered");
    if (isNewAnswer(newestAnswer, seenAt)) markSeen(newestAnswer);
  }, [tab, newestAnswer, seenAt, markSeen]);

  const newestChange = inbox.changes[0]?.createdAt;
  useEffect(() => {
    if (tab !== "changes" || !newestChange || changesSeenAt === undefined) return;
    setChosenTab("changes");
    if (isNewAnswer(newestChange, changesSeenAt)) markChangesSeen(newestChange);
  }, [tab, newestChange, changesSeenAt, markChangesSeen]);

  const remind = (kind: Exclude<InboxKind, "payment">, id: string) =>
    sendReminder.mutate(
      { kind, id },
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
    const { kind } = item;
    const remindedAt = item.lapsed ? undefined : reminders[`${item.kind}:${item.id}`];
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
        warn={long && !item.lapsed}
        faded={item.lapsed}
        extra={
          item.lapsed
            ? t("inbox.lapsed")
            : remindedAt
            ? t(mine ? "inbox.remindedOn" : "inbox.remindsYou", { date: shortDate(new Date(remindedAt)) })
            : undefined
        }
        moreActions={item.moreActions}
      >
        {item.actions}
        {mine && kind !== "payment" ? (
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
              onPress={() => remind(kind, item.id)}
            />
          )
        ) : null}
      </RequestCard>
    );
  };

  const answeredTitle = (item: (typeof answered)[number]) => {
    if (item.group) return dayText(item.group).title;
    if (item.payment) return paymentTitle(item.payment);
    const day = item.kind === "custody_day" ? parseLocalDateInput(item.subject.slice(0, 10)) : null;
    return [childNames(item.childIds), day ? shortDate(day) : item.subject].filter(Boolean).join(" · ");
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
      <View style={{ paddingHorizontal: spacing.page, marginBottom: spacing.md }}>
        <Segmented
          value={tab}
          onChange={setChosenTab}
          options={[
            { value: "toAnswer", label: t("inbox.toAnswer"), count: toAnswer.length },
            { value: "waiting", label: t("inbox.waiting"), count: waiting.length },
            {
              value: "answered",
              label: t("inbox.answered"),
              count: newAnswers || undefined,
            },
            { value: "changes", label: t("inbox.changes"), count: newChanges || undefined },
          ]}
        />
      </View>
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.page,
          paddingBottom: insets.bottom + spacing.xxl,
          gap: spacing.md,
          maxWidth: 760,
          width: "100%",
          alignSelf: "center",
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl {...pull} />
        }
      >
        <PageTip tip="inbox" />
        {seenTip === false ||
        (tab === "toAnswer" && toAnswer.length === 0 && lapsed.length > 0) ? null : (
          <AppText variant="footnote" tone="secondary" style={{ paddingHorizontal: spacing.sm }}>
            {t(`inbox.${tab}Hint`)}
          </AppText>
        )}
        {tab === "changes" ? (
          inbox.changes.length > 0 ? (
            <ChangeList
              changes={inbox.changes}
              seenBefore={changesSeenBefore}
              childNames={childNames}
              personName={personName}
              currencyOf={(childId) =>
                children.find((child) => child.id === childId)?.currency ?? DEFAULT_CURRENCY
              }
            />
          ) : (
            empty("checkmark-circle-outline", t("inbox.changesEmpty"))
          )
        ) : tab === "toAnswer"
          ? toAnswer.length + lapsed.length > 0
            ? [...toAnswer, ...lapsed].map((item) => renderItem(item, false))
            : empty("checkmark-circle-outline", t("inbox.toAnswerEmpty"))
          : tab === "waiting"
            ? waiting.length > 0
              ? waiting.map((item) => renderItem(item, true))
              : empty("checkmark-circle-outline", t("inbox.waitingEmpty"))
            : answered.length > 0
              ? answered.map((item) => {
                  const { group, countered } = item;
                  return (
                    <RequestCard
                      key={`${item.kind}-${item.id}`}
                      icon={ICONS[item.kind]}
                      type={t(`inbox.kind.${item.kind}`)}
                      title={answeredTitle(item)}
                      detail={
                        group
                          ? dayText(group).detail
                          : item.payment
                            ? t(
                                item.payment.status === "pending"
                                  ? "payments.hasPaid"
                                  : item.approved
                                    ? "payments.arrived"
                                    : item.payment.status === "refused"
                                      ? "payments.refusedDetail"
                                      : "payments.notArrived",
                                { name: personName(item.payment.from_user_id) },
                              )
                            : item.schedule
                              ? [
                                  scheduleText(
                                    {
                                      proposed_schedules: item.schedule,
                                      requested_by: user?.id ?? null,
                                    },
                                    new Date(item.answeredAt),
                                  ),
                                  !item.approved && t("inbox.scheduleKept"),
                                ]
                                  .filter(Boolean)
                                  .join("\n")
                              : undefined
                      }
                      meta={[
                        // Who said it is not saved, but with one other parent it is clear.
                        item.schedule && !othersFor(item.childIds).includes(", ") && othersFor(item.childIds),
                        item.answeredBy && item.kind !== "child_invite" && personName(item.answeredBy),
                        shortDate(new Date(item.answeredAt)),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                      isNew={seenBefore !== undefined && isNewAnswer(item.answeredAt, seenBefore)}
                      result={item.approved ? "approved" : countered ? "countered" : "declined"}
                      moreActions={
                        group && canPassOn(group) ? askSomeoneElse(group) : null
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
          childName={childNames(reply.request.childIds)}
          summary={`${dayText(reply.from).title} · ${timeText(reply.from)}`}
          assignee={
            reply.request.requests[0].assigned_user_id
              ? personName(reply.request.requests[0].assigned_user_id)
              : (reply.request.requests[0].assigned_label ?? "")
          }
          nameOf={personName}
          people={peopleToAsk(
            // Only those who share every child it is about.
            (guardians[reply.request.childIds[0]] ?? []).filter(({ userId }) =>
              reply.request.childIds.every((id) =>
                guardians[id]?.some((guardian) => guardian.userId === userId),
              ),
            ),
            [
              user.id,
              reply.request.requests[0].assigned_user_id,
              reply.request.requests[0].requested_by,
              reply.request.requests[0].reviewed_by ??
                inbox.answeredDays.find((day) => day.id === reply.request.id)?.reviewed_by,
            ],
          )}
          approvers={othersFor(reply.request.childIds)}
        />
      ) : null}
      {talkOpen ? (
        <ScheduleAnswerSheet
          key={talkOpen.key}
          userId={user?.id}
          talk={talkOpen}
          visible
          onClose={() => setTalkOpen(null)}
        />
      ) : null}
      {schedule ? (
        <ChildCalendarSheets
          key={`schedule-${schedule.key}`}
          child={{ id: schedule.childId, name: childName(schedule.childId) }}
          childOptions={children}
          initialDate={schedule.date}
          mode="custody"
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
  faded = false,
  extra,
  result,
  isNew = false,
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
  /** It can only be looked at. */
  faded?: boolean;
  extra?: string;
  result?: "approved" | "declined" | "countered";
  /** An answer that was not there last time. */
  isNew?: boolean;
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
    <Card
      style={faded ? { opacity: FADED } : isNew ? { borderColor: colors.primary } : undefined}
    >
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
            {isNew ? `${t("inbox.new")} · ${type}` : type}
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
