import { shownNames } from "../names";
import { pausedOccurrences, pausesActivities } from "./breaks";
import { isCancelled } from "./cancelled";
import {
  getCustodySlots,
  MINUTES_PER_DAY,
  NO_ONE_ID,
  OTHER_PREFIX,
  type CustodySlot,
} from "./custodyDay";
import {
  indexOccurrenceExceptions,
  resolveOccurrence,
  type OccurrenceExceptionRow,
} from "./exceptions";
import { withJoinedParents, type FamilyLink } from "./joinedParents";
import type { CustodyOverride, WeekPattern } from "./types";
import {
  activityOccursOnDate,
  formatLocalDateKey,
  formatMinutes,
  parseDayTimeRanges,
} from "./utils";

// DoPlan as an iCalendar file, for Google Calendar, Outlook and Apple's calendar.
//
// It runs on the server, in supabase/functions/calendar-feed. After a change here
// or in what it imports, run `npm run build:calendar-feed`, and the function has
// to be deployed again. Imports are relative, as "@/" is not known there.

/** What `get_calendar_feed()` in calendar_links.sql returns. */
export type FeedData = {
  userId: string;
  timezone: string;
  language: string;
  children: { id: string; name: string }[];
  events: {
    id: string;
    child_id: string | null;
    activity_name: string;
    start_time: string;
    end_time: string;
    location: string | null;
    event_type: string | null;
    approval_status: string;
  }[];
  activities: {
    id: string;
    child_id: string | null;
    activity_name: string;
    days_of_week: number[];
    recurrence: string | null;
    recurrence_start: string | null;
    start_time: string;
    end_time: string;
    location: string | null;
    approval_status: string;
  }[];
  exceptions: OccurrenceExceptionRow[];
  schedules: {
    child_id: string;
    user_id: string;
    days_of_week: number[];
    day_time_ranges: unknown;
    week_pattern: string | null;
  }[];
  overrides: CustodyOverride[];
  /** Left out until the newer calendar_links.sql has been run. */
  guardians?: FamilyLink[];
  people: {
    user_id: string;
    first_name: string | null;
    last_name: string | null;
    display_name: string | null;
  }[];
};

export const FEED_NAME = "DoPlan";
const DAYS_BACK = 31;
const DAYS_AHEAD = 365;

// The app's own texts need the phone, so the few that are used here are kept here.
const TEXTS = {
  sv: {
    with: (who: string) => `hos ${who}`,
    until: (who: string, time: string) => `hos ${who} till ${time}`,
    from: (who: string, time: string) => `från ${time} hos ${who}`,
    you: "dig",
    noOne: "ingen",
    guardian: "vårdnadshavare",
    and: "och",
    pending: "inte godkänd än",
  },
  en: {
    with: (who: string) => `with ${who}`,
    until: (who: string, time: string) => `with ${who} until ${time}`,
    from: (who: string, time: string) => `from ${time} with ${who}`,
    you: "you",
    noOne: "no one",
    guardian: "guardian",
    and: "and",
    pending: "not approved yet",
  },
};

type Item = {
  uid: string;
  title: string;
  location?: string | null;
  tentative?: boolean;
  /** Your own things make you busy; the children's do not. */
  busy?: boolean;
} & (
  | { firstDay: Date; /** The day after the last. */ endDay: Date }
  | { start: Date; end: Date }
);

const pad = (value: number) => String(value).padStart(2, "0");
const addDays = (day: Date, days: number) =>
  new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);

/** Reads and sets clocks in one time zone, wherever the server is. */
function clockIn(timezone: string) {
  const options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  };
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat("en-US", { ...options, timeZone: timezone });
  } catch {
    format = new Intl.DateTimeFormat("en-US", { ...options, timeZone: "Europe/Stockholm" });
  }
  const read = (at: Date) => {
    const parts = Object.fromEntries(
      format.formatToParts(at).map(({ type, value }) => [type, Number(value)]),
    );
    return [parts.year, parts.month - 1, parts.day, parts.hour, parts.minute] as const;
  };
  const offset = (at: number) =>
    Date.UTC(...read(new Date(at))) - Math.floor(at / 60000) * 60000;
  return {
    /** The date and time there, as if they were this computer's own. */
    toWall: (at: string) => new Date(...read(new Date(at))),
    toMoment: (wall: Date) => {
      const asUtc = Date.UTC(
        wall.getFullYear(),
        wall.getMonth(),
        wall.getDate(),
        wall.getHours(),
        wall.getMinutes(),
      );
      const guess = asUtc - offset(asUtc);
      return new Date(asUtc - offset(guess));
    },
  };
}

function getItems(data: FeedData, now: Date): Item[] {
  const text = data.language === "sv" ? TEXTS.sv : TEXTS.en;
  const clock = clockIn(data.timezone);
  const firstDay = addDays(clock.toWall(now.toISOString()), -DAYS_BACK);
  const days = Array.from({ length: DAYS_BACK + DAYS_AHEAD + 1 }, (_, i) => addDays(firstDay, i));
  const childName = new Map(data.children.map(({ id, name }) => [id, name.trim()]));
  const joined = (names: string[]) =>
    names.length < 2
      ? names.join("")
      : `${names.slice(0, -1).join(", ")} ${text.and} ${names[names.length - 1]}`;

  // --- Activities -----------------------------------------------------------

  /** One for all children who do the same thing at the same time. */
  const together = new Map<string, { childIds: (string | null)[]; ids: string[]; item: Item }>();
  const addActivity = (
    row: { id: string; child_id: string | null; location: string | null; approval_status: string },
    name: string,
    start: Date,
    end: Date,
  ) => {
    const last = new Date(end.getTime() - 60000);
    const startsAtMidnight = start.getHours() === 0 && start.getMinutes() === 0;
    const endsWithDay =
      (end.getHours() === 23 && end.getMinutes() === 59) ||
      (end > start && end.getHours() === 0 && end.getMinutes() === 0);
    const tentative = row.approval_status === "pending";
    const common = { uid: row.id, title: name.trim(), location: row.location?.trim(), tentative };
    const item: Item =
      startsAtMidnight && endsWithDay
        ? { ...common, firstDay: start, endDay: addDays(last, 1) }
        : { ...common, start: clock.toMoment(start), end: clock.toMoment(end) };
    const key = JSON.stringify([
      name.trim(), start.getTime(), end.getTime(), common.location, tentative, row.child_id === null,
    ]);
    const same = together.get(key);
    if (same) {
      same.childIds.push(row.child_id);
      same.ids.push(row.id);
    } else together.set(key, { childIds: [row.child_id], ids: [row.id], item });
  };

  // The rest of the calendar counts in the clock of the computer it runs on.
  const events = data.events.filter((event) => !isCancelled(event)).map((event) => ({
    ...event,
    start_time: clock.toWall(event.start_time).toISOString(),
    end_time: clock.toWall(event.end_time).toISOString(),
  }));
  events.forEach((event) => {
    const start = new Date(event.start_time);
    const end = new Date(event.end_time);
    addActivity(event, event.activity_name, start, end < start ? start : end);
  });

  const exceptions = indexOccurrenceExceptions([
    ...data.exceptions,
    // Last, as those go first.
    ...pausedOccurrences(
      data.activities,
      events.filter((event) => pausesActivities(event) && event.approval_status === "approved"),
    ),
  ]);
  data.activities.forEach((activity) => {
    days.forEach((day) => {
      if (!activityOccursOnDate(activity, day)) return;
      const dateKey = formatLocalDateKey(day);
      const occurrence = resolveOccurrence(
        activity.id,
        dateKey,
        {
          name: activity.activity_name,
          start: activity.start_time.slice(0, 5),
          end: activity.end_time.slice(0, 5),
        },
        exceptions,
      );
      if (!occurrence) return;
      const at = (time: string, extraDays = 0) => {
        const [hours, minutes] = time.split(":").map(Number);
        return new Date(
          day.getFullYear(), day.getMonth(), day.getDate() + extraDays, hours, minutes,
        );
      };
      addActivity(
        { ...activity, id: `${activity.id}-${dateKey}` },
        occurrence.name,
        at(occurrence.start),
        at(occurrence.end, occurrence.end < occurrence.start ? 1 : 0),
      );
    });
  });

  const activities = [...together.values()].map(({ childIds, ids, item }): Item => {
    const names = data.children
      .filter(({ id }) => childIds.includes(id))
      .map(({ name }) => name.trim());
    return {
      ...item,
      uid: [...ids].sort()[0],
      busy: childIds.includes(null),
      title: [item.title, joined(names), item.tentative && text.pending].filter(Boolean).join(" · "),
    };
  });

  // --- Who has the children ---------------------------------------------------

  const names = shownNames(data.people);
  const ownerName = (owner: string) => {
    if (owner === data.userId) return text.you;
    if (owner === NO_ONE_ID) return text.noOne;
    if (owner.startsWith(OTHER_PREFIX)) return owner.slice(OTHER_PREFIX.length);
    return names.get(owner) || text.guardian;
  };
  const ownerNames = (owners: string[]) =>
    joined([...owners].sort((a) => (a === data.userId ? -1 : 1)).map(ownerName));
  const describe = (slots: readonly CustodySlot[]) =>
    slots
      .map((slot, index) => {
        const who = ownerNames(slot.owners);
        if (slot.start > 0) return text.from(who, formatMinutes(slot.start));
        return index === slots.length - 1 && slot.end < MINUTES_PER_DAY
          ? text.until(who, formatMinutes(slot.end))
          : text.with(who);
      })
      .join(", ");

  const schedules = withJoinedParents(data.schedules.map((schedule) => ({
    ...schedule,
    day_time_ranges: parseDayTimeRanges(schedule.day_time_ranges),
    week_pattern: (schedule.week_pattern === "odd" || schedule.week_pattern === "even"
      ? schedule.week_pattern
      : "all") as WeekPattern,
  })), data.guardians ?? []);
  const custody: Item[] = [];
  /** Those that went on until yesterday, and grow by a day while nothing changes. */
  let open = new Map<string, Item & { endDay: Date }>();
  days.forEach((day) => {
    const lines = new Map<string, string[]>();
    data.children.forEach(({ id }) => {
      const line = describe(getCustodySlots(id, day, schedules, data.overrides));
      if (line) lines.set(line, [...(lines.get(line) ?? []), id]);
    });
    const today: typeof open = new Map();
    lines.forEach((childIds, line) => {
      const title = `${joined(childIds.map((id) => childName.get(id) ?? ""))} ${line}`;
      const running = open.get(title);
      const item = running ?? {
        uid: `custody-${formatLocalDateKey(day)}-${childIds[0]}`,
        title,
        firstDay: day,
        endDay: day,
      };
      item.endDay = addDays(day, 1);
      if (!running) custody.push(item);
      today.set(title, item);
    });
    open = today;
  });

  return [...custody, ...activities];
}

// --- iCalendar ----------------------------------------------------------------

const escaped = (value: string) =>
  value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");

/** No line may be over 75 bytes, and å, ä and ö are two each. */
function folded(line: string): string {
  const rows: string[] = [];
  let row = "";
  let size = 0;
  for (const character of line) {
    const bytes = new TextEncoder().encode(character).length;
    if (size + bytes > 73) {
      rows.push(row);
      row = "";
      size = 0;
    }
    row += character;
    size += bytes;
  }
  return [...rows, row].join("\r\n ");
}

const dateValue = (day: Date) => formatLocalDateKey(day).replace(/-/g, "");
const momentValue = (at: Date) =>
  `${at.getUTCFullYear()}${pad(at.getUTCMonth() + 1)}${pad(at.getUTCDate())}` +
  `T${pad(at.getUTCHours())}${pad(at.getUTCMinutes())}00Z`;

/** The whole calendar of one person, ready to send. */
export function buildCalendarFeed(data: FeedData, now: Date): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//DoPlan//DoPlan//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${FEED_NAME}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
    ...getItems(data, now).flatMap((item) => [
      "BEGIN:VEVENT",
      `UID:${item.uid}@doplan.se`,
      `DTSTAMP:${momentValue(now)}`,
      ...("firstDay" in item
        ? [
            `DTSTART;VALUE=DATE:${dateValue(item.firstDay)}`,
            `DTEND;VALUE=DATE:${dateValue(item.endDay)}`,
          ]
        : [`DTSTART:${momentValue(item.start)}`, `DTEND:${momentValue(item.end)}`]),
      `SUMMARY:${escaped(item.title)}`,
      ...(item.location ? [`LOCATION:${escaped(item.location)}`] : []),
      `STATUS:${item.tentative ? "TENTATIVE" : "CONFIRMED"}`,
      `TRANSP:${item.busy ? "OPAQUE" : "TRANSPARENT"}`,
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return `${lines.map(folded).join("\r\n")}\r\n`;
}
