import { householdProposalOf } from "@/lib/householdProposal";
import type { AgendaEvent, CustodyLine, HandoverLine, WaitingLine } from "@/components/calendar/DayAgenda";
import { getHandoverSummary } from "@/components/calendar/HandoverEditor";
import { formatDateRange } from "@/components/ui";
import { getChildCalendarColor } from "@/constants/ChildColors";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import type { FamilyCalendarData, FamilyChild } from "@/hooks/queries/useFamilyCalendar";
import { useCustodyOverrideRequests } from "@/hooks/queries/useCustodyOverrideRequests";
import { useCustodyScheduleProposals } from "@/hooks/queries/useCustodyScheduleProposals";
import { useDeletedAccounts, useFormerPeople } from "@/hooks/queries/useFormerPeople";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import {
  describeCustodyDay,
  getAskedOwners,
  getCustodySlots,
  getHandoverRule,
  NO_ONE_ID,
  OTHER_PREFIX,
} from "@/lib/calendar/custodyDay";
import { isBreak, pausesActivities } from "@/lib/calendar/breaks";
import { isCancelled } from "@/lib/calendar/cancelled";
import { eventsTogether } from "@/lib/calendar/eventsTogether";
import { getEventOnDay, getEventRange } from "@/lib/calendar/eventDays";
import {
  indexOccurrenceExceptions,
  resolveCancelled,
  resolveOccurrence,
} from "@/lib/calendar/exceptions";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import { getWaitingDay, getWaitingSchedules } from "@/lib/calendar/waitingSchedule";
import type { HandoverRule } from "@/lib/calendar/handover";
import {
  activityOccursOnDate,
  formatLocalDateKey,
  formatMinutes,
  getShiftedDate,
  lowerFirst,
  parseMinutes,
} from "@/lib/calendar/utils";
import { parseBirthDate } from "@/lib/dateUtils";
import { getHolidayForDate } from "@/lib/holidays";
import { useLanguage } from "@/lib/i18n";
import { withoutSchedule } from "@/lib/scheduleOffer";
import { useMemo } from "react";

const NO_SCHEDULES: FamilyCalendarData["custodySchedules"] = [];
const NO_OVERRIDES: FamilyCalendarData["overrides"] = [];

const PARENT_FALLBACK_COLORS = ["#1D3557", "#E76F51", "#2A9D8F", "#6A4C93"];

/**
 * What a day holds: events, who has the children, handovers, holidays and
 * birthdays. The calendar and Home both read this, so nothing shows in one and
 * is missing from the other.
 */
export function useCalendarDays(
  data: FamilyCalendarData,
  userId: string | undefined,
  visibleChildren: readonly FamilyChild[],
  /** Your own activities, which only you see. */
  showsPersonal: boolean,
) {
  const { colors } = useTheme();
  const { t } = useLanguage();
  const formerPeople = useFormerPeople();
  const deleted = useDeletedAccounts();
  const { children, events, recurringActivities, guardians } = data;
  // Kept in the database, for whoever goes back to living apart.
  const { hasCustody, mayHaveCustody } = useHousehold();
  const custodySchedules = useMemo(
    () =>
      hasCustody ? data.custodySchedules.filter((row) => mayHaveCustody(row.child_id)) : NO_SCHEDULES,
    [mayHaveCustody, data.custodySchedules, hasCustody],
  );
  const overrides = useMemo(
    () => (hasCustody ? data.overrides.filter((row) => mayHaveCustody(row.child_id)) : NO_OVERRIDES),
    [mayHaveCustody, data.overrides, hasCustody],
  );
  const custodyIds = hasCustody
    ? children.flatMap((child) => (mayHaveCustody(child.id) ? [child.id] : []))
    : [];
  const requests = useCustodyOverrideRequests(custodyIds).data;
  const proposals = useCustodyScheduleProposals(custodyIds, userId).data;
  const { data: links } = useChildGuardians(custodyIds);
  const waitingSchedules = useMemo(
    () => getWaitingSchedules(
        // Without days there is nothing to show as waiting.
        (proposals ?? []).filter(
          (proposal) => !["together", "leave"].includes(householdProposalOf(proposal) ?? ""),
        ),
        custodySchedules,
      ),
    [custodySchedules, proposals],
  );
  const exceptions = useMemo(() => indexOccurrenceExceptions(data.exceptions), [data.exceptions]);

  const childColorMap = useMemo(() => {
    const map: Record<string, { color: string; name: string }> = {};
    children.forEach((child) => {
      map[child.id] = {
        color: getChildCalendarColor(child.id, child.color),
        name: child.name.trim(),
      };
    });
    map[PERSONAL_ID] = {
      color: guardians.find((guardian) => guardian.id === userId)?.color || colors.primary,
      name: t("personal.me"),
    };
    return map;
  }, [children, colors.primary, guardians, t, userId]);

  const guardianColorMap = useMemo(() => {
    const map: Record<string, { color: string; name: string }> = {};
    custodySchedules.forEach((schedule) => {
      if (schedule.color && !map[schedule.user_id]) {
        map[schedule.user_id] = { color: schedule.color, name: "" };
      }
    });
    guardians.forEach((guardian, index) => {
      map[guardian.id] = {
        // The colour picked in the Profile tab wins over the one saved with the
        // schedule, which is only a copy from when it was made (DOP-179).
        color:
          guardian.color ||
          map[guardian.id]?.color ||
          PARENT_FALLBACK_COLORS[index % PARENT_FALLBACK_COLORS.length],
        name: guardian.name.trim() || t("child.guardian"),
      };
    });
    return map;
  }, [custodySchedules, guardians, t]);

  const getEventsForDate = (day: Date): AgendaEvent[] => {
    const dateKey = formatLocalDateKey(day);
    const isVisible = (id: string) => 
      id === PERSONAL_ID ? showsPersonal : visibleChildren.some((child) => child.id === id);
    const childMeta = (id: string, row: { id: string; created_at?: string | null }) => {
      const name = childColorMap[id]?.name || t("child.unknown");
      const color = childColorMap[id]?.color || colors.primary;
      return {
        childId: id,
        childName: name,
        childColor: color,
        sentAt: row.created_at,
        people: [{ rowId: row.id, childId: id, name, color }],
      };
    };

    // Nobody can say yes to it any more.
    const isLapsed = (row: { approval_status?: string | null; user_id?: string | null }) =>
      row.approval_status === "pending" && !!row.user_id && deleted.includes(row.user_id);

    const oneOff = events
      .filter((event) => isVisible(event.child_id))
      .flatMap((event) => {
        const part = getEventOnDay(event, day);
        return part ? [{ event, part, range: getEventRange(event) }] : [];
      })
      .map(({ event, part, range }): AgendaEvent => ({
        ...childMeta(event.child_id, event),
        id: event.id,
        title: event.activity_name,
        startLabel: part.start,
        endLabel: part.end,
        daysLabel: range.from === range.to ? undefined : formatDateRange(range),
        location: event.location,
        isRecurring: false,
        isBreak: isBreak(event),
        // Not until the other guardian has said yes.
        pausesActivities: pausesActivities(event) && event.approval_status === "approved",
        isPending: event.approval_status === "pending" && !isLapsed(event),
        isLapsed: isLapsed(event),
        isDeclined: event.approval_status === "declined",
        isCancelled: isCancelled(event),
        isWaiting: event.waiting,
        source: {
          ...event,
          location: event.location ?? undefined,
          notes: event.notes ?? undefined,
        },
      }));

    const recurring = recurringActivities
      .filter((activity) => isVisible(activity.child_id) && activityOccursOnDate(activity, day))
      .flatMap((activity): AgendaEvent[] => {
        // A repeating activity cancelled (or changed) for this date only.
        const base = {
          name: activity.activity_name,
          start: activity.start_time.slice(0, 5),
          end: activity.end_time.slice(0, 5),
        };
        const calledOff = resolveCancelled(activity.id, dateKey, base, exceptions);
        const occurrence =
          calledOff ?? resolveOccurrence(activity.id, dateKey, base, exceptions);
        if (!occurrence) return [];

        const id = `recurring-${activity.id}-${dateKey}`;
        return [
          {
            ...childMeta(activity.child_id, activity),
            id,
            title: occurrence.name,
            startLabel: occurrence.start,
            endLabel: occurrence.end,
            location: activity.location,
            isRecurring: true,
            isPending: activity.approval_status === "pending" && !isLapsed(activity),
            isLapsed: isLapsed(activity),
            isDeclined: activity.approval_status === "declined",
            isCancelled: !!calledOff,
            isWaiting: activity.waiting,
            source: {
              id,
              child_id: activity.child_id,
              activity_name: occurrence.name,
              start_time: occurrence.start,
              end_time: occurrence.end,
              isRecurring: true,
              recurringActivityId: activity.id,
              recurrenceDate: dateKey,
              isCancelled: !!calledOff,
            },
          },
        ];
      });

    return eventsTogether([...oneOff, ...recurring]).sort((a, b) => a.startLabel.localeCompare(b.startLabel));
  };

  // --- Custody --------------------------------------------------------------

  const slotsFor = (id: string, day: Date) => getCustodySlots(id, day, custodySchedules, overrides);

  const ownerName = (owner: string) => {
    if (owner === userId) return t("custody.you");
    if (owner === NO_ONE_ID) return t("custody.noOne");
    if (owner.startsWith(OTHER_PREFIX)) return owner.slice(OTHER_PREFIX.length);
    return guardianColorMap[owner]?.name || formerPeople[owner] || t("child.guardian");
  };

  const joinNames = (names: string[]) =>
    names.length < 2
      ? names.join("")
      : t("custody.and", { first: names.slice(0, -1).join(", "), last: names[names.length - 1] });

  const ownerNames = (owners: string[]) =>
    joinNames([...owners].sort((a) => (a === userId ? -1 : 1)).map(ownerName));

  /** "Both with you", or the names when it is not about all of them. */
  const childrenWith = (names: string[], total: number, who: string) =>
    names.length < total
      ? t("custody.someWith", { names: joinNames(names), who })
      : total === 1
        ? t("custody.with", { who })
        : t(total === 2 ? "custody.bothWith" : "custody.allWith", { who });

  /** Who has them through the day, one after the other. `base` is the first of them. */
  const wholeDayText = (base: string, info: NonNullable<ReturnType<typeof describeCustodyDay>>) =>
    [
      info.from !== null && info.until !== null
        ? t("custody.between", { text: base, from: formatMinutes(info.from), until: formatMinutes(info.until) })
        : info.until !== null
          ? t("custody.until", { text: base, time: formatMinutes(info.until) })
          : info.from !== null
            ? t("custody.from", { text: base, time: formatMinutes(info.from) })
            : base,
      ...info.handovers.map(({ owners }, index) => {
        const next = info.handovers[index + 1];
        return next
          ? t("custody.thenUntil", { who: ownerNames(owners), time: formatMinutes(next.minute) })
          : t("custody.then", { who: ownerNames(owners) });
      }),
    ].join(", ");

  /** The day in a schedule that nobody has answered, when it depends on the answer. */
  const getWaitingFromSchedule = (day: Date, of: readonly FamilyChild[]): WaitingLine[] => {
    const today = new Date();
    const dateKey = formatLocalDateKey(day);
    const groups = new Map<string, { names: string[]; info: ReturnType<typeof describeCustodyDay> }>();
    const same: string[] = [];
    // Those who share the child do not want the schedule, so no answer will come.
    const notUsed = new Map<string, string[]>();
    of.forEach((child) => {
      // A change asked for that very day is what is shown.
      if (requests?.some((item) => item.child_id === child.id && item.date.slice(0, 10) === dateKey)) return;
      const waiting = getWaitingDay(
        child.id,
        day,
        waitingSchedules.get(child.id),
        custodySchedules,
        overrides,
        today,
      );
      if (!waiting) return;
      if (waiting.isSame) {
        const others = userId ? withoutSchedule(links?.[child.id], userId) : [];
        if (others.length === 0) same.push(child.name.trim());
        else {
          const who = joinNames(others.map(({ name }) => name || t("child.guardian")));
          notUsed.set(who, [...(notUsed.get(who) ?? []), child.name.trim()]);
        }
        return;
      }
      const info = describeCustodyDay(waiting.slots, waiting.previous);
      const key = JSON.stringify(info);
      groups.set(key, { info, names: [...(groups.get(key)?.names ?? []), child.name.trim()] });
    });
    const lines = [...groups].map(([key, { names, info }]) => {
      const base = childrenWith(names, of.length, ownerNames(info?.owners ?? [NO_ONE_ID]));
      return {
        key: `schedule-${key}`,
        text: t("calendar.waitingDay", { text: info ? wholeDayText(base, info) : base }),
        isSchedule: true,
      };
    });
    for (const [name, names] of notUsed) {
      const text = t("family.notUsed", { name });
      lines.push({
        key: `schedule-off-${name}`,
        text: names.length < of.length ? `${joinNames(names)}: ${text}` : text,
        isSchedule: true,
      });
    }
    // Who has them is said already, only not that it waits.
    if (same.length === 0) return lines;
    const text = t("calendar.waitingSchedule");
    return [
      ...lines,
      {
        key: "schedule",
        text: same.length < of.length ? `${joinNames(same)}: ${lowerFirst(text)}` : text,
        isSchedule: true,
      },
    ];
  };

  /** Changes of the day that nobody has answered: they do not apply yet. */
  const getWaiting = (day: Date, of: readonly FamilyChild[]): WaitingLine[] => {
    const dateKey = formatLocalDateKey(day);
    const groups = new Map<string, { names: string[]; owners: string[]; from: string; until: string }>();
    of.forEach((child) => {
      const request = requests?.find(
        (item) => item.child_id === child.id && item.date.slice(0, 10) === dateKey,
      );
      if (!request) return;
      const asked = {
        owners: getAskedOwners(request, day, custodySchedules),
        from: request.start_time?.slice(0, 5) ?? "00:00",
        until: request.end_time?.slice(0, 5) ?? "00:00",
      };
      const key = JSON.stringify(asked);
      groups.set(key, { ...asked, names: [...(groups.get(key)?.names ?? []), child.name.trim()] });
    });
    return [...groups].map(([key, { names, owners, from, until }]) => {
      const text = childrenWith(names, of.length, ownerNames(owners));
      const when =
        from === until
          ? text
          : until === "00:00"
            ? t("custody.from", { text, time: from })
            : from === "00:00"
              ? t("custody.until", { text, time: until })
              : t("custody.between", { text, from, until });
      return { key, text: t("calendar.waitingDay", { text: when }) };
    });
  };

  /** Children in the same situation share one line, e.g. "Both with you". */
  const getCustodyText = (
    day: Date,
    of: readonly FamilyChild[] = visibleChildren,
  ): { custody: CustodyLine[]; handovers: HandoverLine[]; waiting: WaitingLine[] } => {
    const yesterday = getShiftedDate(day, "prev");
    const groups = new Map<
      string,
      { ids: string[]; names: string[]; info: NonNullable<ReturnType<typeof describeCustodyDay>>; rule: HandoverRule | null }
    >();
    const handoverGroups = new Map<string, { ids: string[]; names: string[]; minute: number; owners: string[]; note: string }>();

    of.forEach((child) => {
      const info = describeCustodyDay(slotsFor(child.id, day), slotsFor(child.id, yesterday));
      if (!info) return;
      const { handovers: childHandovers, ...line } = info;
      const agreed = getHandoverRule(child.id, day, custodySchedules, overrides);
      // One with a time is a handover of its own, further down.
      const rule = line.changedOvernight && agreed?.kind !== "custom" ? agreed : null;
      const key = JSON.stringify([info, rule && getHandoverSummary(rule)]);
      groups.set(key, {
        info,
        rule,
        ids: [...(groups.get(key)?.ids ?? []), child.id],
        names: [...(groups.get(key)?.names ?? []), child.name.trim()] });
      childHandovers.forEach((change) => {
        const isAgreed = agreed?.kind === "custom" && parseMinutes(agreed.time) === change.minute;
        const handover = { ...change, note: isAgreed ? agreed.note.trim() : "" };
        const handoverKey = JSON.stringify(handover);
        handoverGroups.set(handoverKey, {
          ...handover,
          ids: [...(handoverGroups.get(handoverKey)?.ids ?? []), child.id],
          names: [...(handoverGroups.get(handoverKey)?.names ?? []), child.name.trim()],
        });
      });
    });

    const total = of.length;
    return {
      custody: [...groups].map(([key, { ids, names, info, rule }]) => {
        const base = childrenWith(names, total, ownerNames(info.owners));
        const text =
          info.from !== null && info.until !== null
            ? t("custody.between", { text: base, from: formatMinutes(info.from), until: formatMinutes(info.until) })
            : info.until !== null
              ? t("custody.until", { text: base, time: formatMinutes(info.until) })
              : info.from !== null
                ? t("custody.from", { text: base, time: formatMinutes(info.from) })
                : base;
        // Everyone who has them that day, so that nobody is only found further down.
        const wholeDay = wholeDayText(base, info);
        return {
          key,
          text: !info.changedOvernight
            ? text
            : rule
              ? t("calendar.handoverWhen", { text, when: lowerFirst(getHandoverSummary(rule)) })
              : t("calendar.handoverDay", { text }),
          shortText: info.changedOvernight
            ? t("calendar.handoverShort", {
                text: wholeDay,
                when: rule ? lowerFirst(getHandoverSummary(rule)) : t("calendar.noTimeSet"),
              })
            : wholeDay,
          mine:
            !!userId &&
            [info, ...info.handovers].some(({ owners }) => owners.includes(userId)),
          changed: info.changedOvernight,
          childIds: ids,
        };
      }),
      handovers: [...handoverGroups].map(([key, { ids, names, minute, owners, note }]) => {
        const text = [t("custody.handoverTo", { who: ownerNames(owners) }), note && `“${note}”`]
          .filter(Boolean)
          .join(" · ");
        return {
          key,
          childIds: ids,
          timeLabel: formatMinutes(minute),
          text: names.length < total ? `${joinNames(names)}: ${text}` : text,
        };
      }),
      waiting: [...getWaiting(day, of), ...getWaitingFromSchedule(day, of)],
    };
  };

  const lastOwners = (day: Date, childId: string) => {
    const owners = slotsFor(childId, day).at(-1)?.owners;
    return owners && !owners.includes(NO_ONE_ID) ? owners : null;
  };

  /** "With Andy": whoever has the child when the day ends. Null when nobody is scheduled. */
  const getHolderText = (day: Date, childId: string): string | null => {
    const owners = lastOwners(day, childId);
    return owners && t("custody.with", { who: ownerNames(owners) });
  };

  /** Whether the child goes from this account to somebody else that day. */
  const leavesMe = (day: Date, childId: string): boolean => {
    const owners = lastOwners(day, childId);
    return (
      !!userId &&
      !!owners &&
      !owners.includes(userId) &&
      !!lastOwners(getShiftedDate(day, "prev"), childId)?.includes(userId)
    );
  };

  // Children whose birthday (month/day, any year) falls on `day`.
  const getBirthdaysForDate = (day: Date): string[] =>
    visibleChildren
      .filter((child) => {
        const dob = parseBirthDate(child.date_of_birth);
        return !!dob && dob.getMonth() === day.getMonth() && dob.getDate() === day.getDate();
      })
      .map((child) => child.name.trim());

  /** Holiday and birthdays. */
  const getNotesForDate = (day: Date): string[] => {
    const holiday = getHolidayForDate(day);
    return [
      ...(holiday ? [holiday] : []),
      ...getBirthdaysForDate(day).map((name) => `🎂 ${t("calendar.birthday", { name })}`),
    ];
  };

  /** In any month, so it is explained also when another one is scrolled to. */
  const anyWaiting = visibleChildren.some(
    (child) =>
      waitingSchedules.has(child.id) || requests?.some((request) => request.child_id === child.id),
  );

  return {
    anyWaiting,
    childColorMap,
    slotsFor,
    getEventsForDate,
    getCustodyText,
    getHolderText,
    leavesMe,
    getBirthdaysForDate,
    getNotesForDate,
  };
}
