// Made by `npm run build:calendar-feed`. Do not edit.
/* eslint-disable */

// lib/names.ts
var clean = (value) => value?.trim() ?? "";
var shownName = (person) => clean(person.first_name) || fullName(person);
var fullName = (person) => clean(person.display_name) || [person.first_name, person.last_name].map(clean).filter(Boolean).join(" ") || clean(person.email);
function shownNames(people) {
  const firstNames = people.map((person) => shownName(person).toLocaleLowerCase());
  return new Map(
    people.map((person, index) => {
      const isShared = firstNames.some(
        (name, other) => name === firstNames[index] && people[other].user_id !== person.user_id
      );
      return [person.user_id, isShared ? fullName(person) : shownName(person)];
    })
  );
}

// lib/calendar/handover.ts
var TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
function readHandover(value) {
  if (!value || typeof value !== "object") return null;
  const { kind, time, note } = value;
  const known = [...MAIN_HANDOVERS, ...MORE_HANDOVERS].find((option) => option === kind);
  if (!known || typeof time !== "string" || !TIME.test(time)) return null;
  return { kind: known, time, note: typeof note === "string" ? note : "" };
}
var MAIN_HANDOVERS = ["schoolStart", "schoolEnd", "custom"];
var MORE_HANDOVERS = ["afterCare", "activity", "broughtHome", "collectedHome"];

// lib/calendar/rollingPlan.ts
var MAX_TURN_DAYS = 14;
var MAX_TURNS = 60;
var readPlan = (value) => {
  if (!value || typeof value !== "object") return null;
  const { kind, start, turns } = value;
  if (kind !== "weeks" && kind !== "days") return null;
  if (typeof start !== "string" || !/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(start)) {
    return null;
  }
  if (!Array.isArray(turns) || turns.length < 2 || turns.length > MAX_TURNS) return null;
  const read = turns.flatMap(
    (turn) => typeof turn?.guardianId === "string" && Number.isInteger(turn.days) && turn.days >= 1 && turn.days <= MAX_TURN_DAYS ? [{ guardianId: turn.guardianId, days: turn.days }] : []
  );
  return read.length === turns.length ? { kind, start, turns: read } : null;
};
function readRolling(value) {
  const plan = readPlan(value);
  if (!plan) return null;
  const { previous, nothingBefore } = value;
  const before = readPlan(previous);
  return {
    ...plan,
    ...before ? { previous: before } : {},
    ...nothingBefore === true ? { nothingBefore } : {}
  };
}

// lib/calendar/utils.ts
var parseDayTimeRanges = (value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const result = {};
  for (const [key, range] of Object.entries(value)) {
    const dayOfWeek = Number(key);
    if (Number.isNaN(dayOfWeek) || !range || typeof range !== "object" || typeof range.start !== "string" || typeof range.end !== "string") {
      continue;
    }
    result[dayOfWeek] = { start: range.start, end: range.end };
  }
  const handover = readHandover(value.handover);
  if (handover) result.handover = handover;
  const rolling = readRolling(value.rolling);
  if (rolling) result.rolling = rolling;
  return result;
};
var getDayOfWeekMondayIndex = (date) => (date.getDay() + 6) % 7;
function activityOccursOnDate(activity, date) {
  const start = parseLocalDateInput(activity.recurrence_start ?? "");
  if (start && date < start) return false;
  if (activity.recurrence === "monthly") {
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    return !!start && date.getDate() === Math.min(start.getDate(), last.getDate());
  }
  if (!activity.days_of_week.includes(getDayOfWeekMondayIndex(date))) return false;
  if (activity.recurrence !== "biweekly") return true;
  if (!start) return false;
  const day = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5;
  return (day(date) - day(start)) % 14 < 7;
}
var formatLocalDateInput = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
var formatLocalDateKey = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};
var parseLocalDateInput = (text) => {
  const trimmed = text.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  const parsed = new Date(year, month - 1, day);
  if (Number.isNaN(parsed.getTime()) || parsed.getFullYear() !== year || parsed.getMonth() !== month - 1 || parsed.getDate() !== day) {
    return null;
  }
  return parsed;
};
var formatMinutes = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
var parseMinutes = (time) => {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return null;
  const hour = Number.parseInt(match[1], 10);
  const minute = Number.parseInt(match[2], 10);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return hour * 60 + minute;
};
var getIsoWeekNumber = (date) => {
  const utcDate = new Date(
    Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  );
  const dayNum = utcDate.getUTCDay() || 7;
  utcDate.setUTCDate(utcDate.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utcDate.getUTCFullYear(), 0, 1));
  return Math.ceil(
    ((utcDate.getTime() - yearStart.getTime()) / 864e5 + 1) / 7
  );
};
var getWeekPatternForDate = (date) => getIsoWeekNumber(date) % 2 === 0 ? "even" : "odd";
var getShiftedDate = (baseDate, direction) => {
  const nextDate = new Date(baseDate);
  if (direction === "prev") {
    nextDate.setDate(nextDate.getDate() - 1);
  } else {
    nextDate.setDate(nextDate.getDate() + 1);
  }
  return nextDate;
};

// lib/calendar/overrideRange.ts
var dayNumber = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5;
function countRangeDays(range) {
  const from = parseLocalDateInput(range.from);
  const to = parseLocalDateInput(range.to);
  if (!from || !to) return 0;
  return Math.max(0, dayNumber(to) - dayNumber(from) + 1);
}
function getRangeDates(range) {
  const from = parseLocalDateInput(range.from);
  if (!from) return [];
  return Array.from(
    { length: Math.min(366, countRangeDays(range)) },
    (_, index) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + index)
  );
}

// lib/calendar/eventDays.ts
function getEventRange(event) {
  const start = new Date(event.start_time);
  const end = new Date(event.end_time);
  const from = formatLocalDateInput(start);
  if (!(end > start)) return { from, to: from };
  return { from, to: formatLocalDateInput(new Date(end.getTime() - 1)) };
}

// lib/calendar/breaks.ts
var PAUSING_BREAK_TYPE = "school_break_paused";
var pausesActivities = (event) => event.event_type === PAUSING_BREAK_TYPE;
var pausedOccurrences = (activities, breaks) => breaks.flatMap((item) => {
  const days = getRangeDates(getEventRange(item)).map(formatLocalDateKey);
  return activities.filter((activity) => activity.child_id === item.child_id).flatMap(
    (activity) => days.map((day) => ({
      activity_id: activity.id,
      occurrence_date: day,
      is_cancelled: true,
      paused: true,
      activity_name: null,
      start_time: null,
      end_time: null
    }))
  );
});

// lib/calendar/cancelled.ts
var PREFIX = "cancelled_";
var NOT_CANCELLED = `event_type.is.null,event_type.not.like.${PREFIX}*`;
var isCancelled = (event) => !!event.event_type?.startsWith(PREFIX);

// lib/calendar/custodyRequests.ts
var MINUTES_PER_DAY = 24 * 60;
var getOverrideSpans = (override) => {
  const wholeDay = [{ startMinutes: 0, endMinutes: MINUTES_PER_DAY }];
  if (!override.start_time || !override.end_time) return wholeDay;
  const start = parseMinutes(override.start_time.slice(0, 5));
  const end = parseMinutes(override.end_time.slice(0, 5));
  if (start === null || end === null || start === end) return wholeDay;
  if (end > start) return [{ startMinutes: start, endMinutes: end }];
  return [
    { startMinutes: 0, endMinutes: end },
    { startMinutes: start, endMinutes: MINUTES_PER_DAY }
  ].filter((span) => span.endMinutes > span.startMinutes);
};
var getOverrideAssignee = (override, nameOf) => {
  if (override.assigned_user_id) {
    return {
      kind: "parent",
      userId: override.assigned_user_id,
      name: nameOf(override.assigned_user_id) ?? "Guardian"
    };
  }
  const label = override.assigned_label?.trim();
  if (label) return { kind: "other", name: label };
  return { kind: "none" };
};
var COUNTER_WINDOW_MS = 10 * 60 * 1e3;
var subtractSpan = (span, cut) => {
  const pieces = [];
  if (cut.startMinutes > span.startMinutes) {
    pieces.push({
      ...span,
      endMinutes: Math.min(span.endMinutes, cut.startMinutes)
    });
  }
  if (cut.endMinutes < span.endMinutes) {
    pieces.push({
      ...span,
      startMinutes: Math.max(span.startMinutes, cut.endMinutes)
    });
  }
  if (cut.endMinutes <= span.startMinutes || cut.startMinutes >= span.endMinutes) {
    return [span];
  }
  return pieces.filter((piece) => piece.endMinutes > piece.startMinutes);
};
var applyOverrideToSpans = (schedule, overrideSpans, overrideUserId) => {
  const clipped = overrideSpans.reduce(
    (spans, cut) => spans.flatMap((span) => subtractSpan(span, cut)),
    [...schedule]
  );
  return [
    ...clipped,
    ...overrideSpans.map((span) => ({ ...span, userId: overrideUserId }))
  ];
};

// lib/calendar/custodyRolling.ts
var getCycleLength = (plan) => plan.turns.reduce((sum, turn) => sum + turn.days, 0);
var dayNumber2 = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5;
function getRollingOwner(plan, date) {
  const start = parseLocalDateInput(plan.start);
  const length = getCycleLength(plan);
  if (!start || length <= 0) return null;
  const elapsed = dayNumber2(date) - dayNumber2(start);
  if (elapsed < 0) return null;
  let day = elapsed % length;
  for (const turn of plan.turns) {
    if (day < turn.days) return turn.guardianId;
    day -= turn.days;
  }
  return null;
}

// lib/calendar/custodyDay.ts
var MINUTES_PER_DAY2 = 24 * 60;
var NO_ONE_ID = "override:no-one";
var OTHER_PREFIX = "override:label:";
var getOverrideOwner = (override) => {
  const assignee = getOverrideAssignee(override, () => void 0);
  if (assignee.kind === "parent") return assignee.userId;
  return assignee.kind === "other" ? `${OTHER_PREFIX}${assignee.name}` : NO_ONE_ID;
};
var sameOwners = (a, b) => a.length === b.length && a.every((owner, index) => owner === b[index]);
var scheduleSpans = (schedule, dayOfWeek) => {
  const span = (startMinutes, endMinutes) => ({
    startMinutes,
    endMinutes,
    userId: schedule.user_id
  });
  const range = schedule.day_time_ranges?.[dayOfWeek];
  const start = range?.start ? parseMinutes(range.start) : null;
  const end = range?.end ? parseMinutes(range.end) : null;
  if (start === null || end === null || start === end) return [span(0, MINUTES_PER_DAY2)];
  if (end > start) return [span(start, end === MINUTES_PER_DAY2 - 1 ? MINUTES_PER_DAY2 : end)];
  return [span(0, end), span(start, MINUTES_PER_DAY2)].filter((s) => s.endMinutes > s.startMinutes);
};
var getScheduledSpans = (childId, date, schedules) => {
  const rolling = schedules.find(
    (schedule) => schedule.child_id === childId && schedule.day_time_ranges?.rolling
  )?.day_time_ranges?.rolling;
  if (rolling) {
    const owner = getRollingOwner(rolling, date) ?? (rolling.previous ? getRollingOwner(rolling.previous, date) : null);
    if (owner) return [{ startMinutes: 0, endMinutes: MINUTES_PER_DAY2, userId: owner }];
    if (rolling.nothingBefore) return [];
  }
  const dayOfWeek = getDayOfWeekMondayIndex(date);
  const weekPattern = getWeekPatternForDate(date);
  return schedules.filter((schedule) => {
    const pattern = schedule.week_pattern || "all";
    return schedule.child_id === childId && schedule.days_of_week.includes(dayOfWeek) && (pattern === "all" || pattern === weekPattern);
  }).flatMap((schedule) => scheduleSpans(schedule, dayOfWeek));
};
function getHandoverRule(childId, date, schedules, overrides) {
  const rule = schedules.filter((schedule) => schedule.child_id === childId).flatMap((schedule) => readHandover(schedule.day_time_ranges?.handover) ?? [])[0];
  if (!rule) return null;
  const yesterday = getShiftedDate(date, "prev");
  const yesterdayKey = formatLocalDateKey(yesterday);
  if (overrides.some((o) => o.child_id === childId && o.date.slice(0, 10) === yesterdayKey)) {
    return null;
  }
  const before = getScheduledSpans(childId, yesterday, schedules);
  const after = getScheduledSpans(childId, date, schedules);
  const wholeDays = [...before, ...after].every(
    (span) => span.startMinutes === 0 && span.endMinutes === MINUTES_PER_DAY2
  );
  const someoneNew = after.some(({ userId }) => !before.some((span) => span.userId === userId));
  return before.length > 0 && wholeDays && someoneNew ? rule : null;
}
function getCustodySlots(childId, date, schedules, overrides) {
  const dateKey = formatLocalDateKey(date);
  let spans = getScheduledSpans(childId, date, schedules);
  const rule = getHandoverRule(childId, date, schedules, overrides);
  const minute = rule?.kind === "custom" ? parseMinutes(rule.time) : null;
  if (minute) {
    spans = [
      ...getScheduledSpans(childId, getShiftedDate(date, "prev"), schedules).map((span) => ({
        ...span,
        endMinutes: minute
      })),
      ...spans.map((span) => ({ ...span, startMinutes: minute }))
    ];
  }
  for (const override of overrides) {
    if (override.child_id !== childId || override.date.slice(0, 10) !== dateKey) continue;
    spans = applyOverrideToSpans(spans, getOverrideSpans(override), getOverrideOwner(override));
  }
  const edges = [...new Set(spans.flatMap((s) => [s.startMinutes, s.endMinutes]))].sort(
    (a, b) => a - b
  );
  const slots = [];
  for (let index = 0; index < edges.length - 1; index += 1) {
    const [start, end] = [edges[index], edges[index + 1]];
    const owners = [
      ...new Set(
        spans.filter((s) => s.startMinutes <= start && s.endMinutes >= end).map((s) => s.userId)
      )
    ].sort();
    if (owners.length === 0) continue;
    const last = slots[slots.length - 1];
    if (last && last.end === start && sameOwners(last.owners, owners)) last.end = end;
    else slots.push({ start, end, owners });
  }
  return slots;
}

// lib/calendar/exceptions.ts
var occurrenceKey = (activityId, dateKey) => `${activityId}|${dateKey}`;
var indexOccurrenceExceptions = (rows) => new Map(
  (rows ?? []).map((row) => [
    occurrenceKey(row.activity_id, row.occurrence_date.slice(0, 10)),
    row
  ])
);
var withChanges = (base, exception) => ({
  name: exception.activity_name?.trim() || base.name,
  start: exception.start_time?.slice(0, 5) || base.start,
  end: exception.end_time?.slice(0, 5) || base.end
});
var resolveOccurrence = (activityId, dateKey, base, exceptions) => {
  const exception = exceptions.get(occurrenceKey(activityId, dateKey));
  if (!exception) return base;
  return exception.is_cancelled ? null : withChanges(base, exception);
};

// lib/calendar/joinedParents.ts
function withJoinedParents(schedules, links) {
  return schedules.map((schedule) => {
    const rolling = schedule.day_time_ranges?.rolling;
    if (!rolling) return schedule;
    const guardians = [
      ...new Set(
        links.filter((link) => link.child_id === schedule.child_id && link.role !== "child").map((link) => link.user_id)
      )
    ];
    const other = guardians.find((id) => id !== schedule.user_id);
    if (guardians.length !== 2 || !guardians.includes(schedule.user_id) || !other) return schedule;
    const known = (turns) => turns.map(
      (turn) => turn.guardianId.startsWith(OTHER_PREFIX) ? { ...turn, guardianId: other } : turn
    );
    const { previous } = rolling;
    const hasStandIn = rolling.turns.some((turn) => turn.guardianId.startsWith(OTHER_PREFIX));
    return {
      ...schedule,
      day_time_ranges: {
        ...schedule.day_time_ranges,
        rolling: {
          ...rolling,
          turns: known(rolling.turns),
          ...previous ? { previous: { ...previous, turns: known(previous.turns) } } : {}
        }
      },
      ...hasStandIn ? { filledInAlone: true } : {}
    };
  });
}

// lib/calendar/calendarFeed.ts
var FEED_NAME = "DoPlan";
var DAYS_BACK = 31;
var DAYS_AHEAD = 365;
var TEXTS = {
  sv: {
    with: (who) => `hos ${who}`,
    until: (who, time) => `hos ${who} till ${time}`,
    from: (who, time) => `från ${time} hos ${who}`,
    you: "dig",
    noOne: "ingen",
    guardian: "vårdnadshavare",
    and: "och",
    pending: "inte godkänd än"
  },
  en: {
    with: (who) => `with ${who}`,
    until: (who, time) => `with ${who} until ${time}`,
    from: (who, time) => `from ${time} with ${who}`,
    you: "you",
    noOne: "no one",
    guardian: "guardian",
    and: "and",
    pending: "not approved yet"
  }
};
var pad = (value) => String(value).padStart(2, "0");
var addDays = (day, days) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + days);
function clockIn(timezone) {
  const options = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  };
  let format;
  try {
    format = new Intl.DateTimeFormat("en-US", { ...options, timeZone: timezone });
  } catch {
    format = new Intl.DateTimeFormat("en-US", { ...options, timeZone: "Europe/Stockholm" });
  }
  const read = (at) => {
    const parts = Object.fromEntries(
      format.formatToParts(at).map(({ type, value }) => [type, Number(value)])
    );
    return [parts.year, parts.month - 1, parts.day, parts.hour, parts.minute];
  };
  const offset = (at) => Date.UTC(...read(new Date(at))) - Math.floor(at / 6e4) * 6e4;
  return {
    /** The date and time there, as if they were this computer's own. */
    toWall: (at) => new Date(...read(new Date(at))),
    toMoment: (wall) => {
      const asUtc = Date.UTC(
        wall.getFullYear(),
        wall.getMonth(),
        wall.getDate(),
        wall.getHours(),
        wall.getMinutes()
      );
      const guess = asUtc - offset(asUtc);
      return new Date(asUtc - offset(guess));
    }
  };
}
function getItems(data, now) {
  const text = data.language === "sv" ? TEXTS.sv : TEXTS.en;
  const clock = clockIn(data.timezone);
  const firstDay = addDays(clock.toWall(now.toISOString()), -DAYS_BACK);
  const days = Array.from({ length: DAYS_BACK + DAYS_AHEAD + 1 }, (_, i) => addDays(firstDay, i));
  const childName = new Map(data.children.map(({ id, name }) => [id, name.trim()]));
  const joined = (names2) => names2.length < 2 ? names2.join("") : `${names2.slice(0, -1).join(", ")} ${text.and} ${names2[names2.length - 1]}`;
  const together = /* @__PURE__ */ new Map();
  const addActivity = (row, name, start, end) => {
    const last = new Date(end.getTime() - 6e4);
    const startsAtMidnight = start.getHours() === 0 && start.getMinutes() === 0;
    const endsWithDay = end.getHours() === 23 && end.getMinutes() === 59 || end > start && end.getHours() === 0 && end.getMinutes() === 0;
    const tentative = row.approval_status === "pending";
    const common = { uid: row.id, title: name.trim(), location: row.location?.trim(), tentative };
    const item = startsAtMidnight && endsWithDay ? { ...common, firstDay: start, endDay: addDays(last, 1) } : { ...common, start: clock.toMoment(start), end: clock.toMoment(end) };
    const key = JSON.stringify([
      name.trim(),
      start.getTime(),
      end.getTime(),
      common.location,
      tentative,
      row.child_id === null
    ]);
    const same = together.get(key);
    if (same) {
      same.childIds.push(row.child_id);
      same.ids.push(row.id);
    } else together.set(key, { childIds: [row.child_id], ids: [row.id], item });
  };
  const events = data.events.filter((event) => !isCancelled(event)).map((event) => ({
    ...event,
    start_time: clock.toWall(event.start_time).toISOString(),
    end_time: clock.toWall(event.end_time).toISOString()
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
      events.filter((event) => pausesActivities(event) && event.approval_status === "approved")
    )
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
          end: activity.end_time.slice(0, 5)
        },
        exceptions
      );
      if (!occurrence) return;
      const at = (time, extraDays = 0) => {
        const [hours, minutes] = time.split(":").map(Number);
        return new Date(
          day.getFullYear(),
          day.getMonth(),
          day.getDate() + extraDays,
          hours,
          minutes
        );
      };
      addActivity(
        { ...activity, id: `${activity.id}-${dateKey}` },
        occurrence.name,
        at(occurrence.start),
        at(occurrence.end, occurrence.end < occurrence.start ? 1 : 0)
      );
    });
  });
  const activities = [...together.values()].map(({ childIds, ids, item }) => {
    const names2 = data.children.filter(({ id }) => childIds.includes(id)).map(({ name }) => name.trim());
    return {
      ...item,
      uid: [...ids].sort()[0],
      busy: childIds.includes(null),
      title: [item.title, joined(names2), item.tentative && text.pending].filter(Boolean).join(" · ")
    };
  });
  const names = shownNames(data.people);
  const ownerName = (owner) => {
    if (owner === data.userId) return text.you;
    if (owner === NO_ONE_ID) return text.noOne;
    if (owner.startsWith(OTHER_PREFIX)) return owner.slice(OTHER_PREFIX.length);
    return names.get(owner) || text.guardian;
  };
  const ownerNames = (owners) => joined([...owners].sort((a) => a === data.userId ? -1 : 1).map(ownerName));
  const describe = (slots) => slots.map((slot, index) => {
    const who = ownerNames(slot.owners);
    if (slot.start > 0) return text.from(who, formatMinutes(slot.start));
    return index === slots.length - 1 && slot.end < MINUTES_PER_DAY2 ? text.until(who, formatMinutes(slot.end)) : text.with(who);
  }).join(", ");
  const schedules = withJoinedParents(data.schedules.map((schedule) => ({
    ...schedule,
    day_time_ranges: parseDayTimeRanges(schedule.day_time_ranges),
    week_pattern: schedule.week_pattern === "odd" || schedule.week_pattern === "even" ? schedule.week_pattern : "all"
  })), data.guardians ?? []);
  const custody = [];
  let open = /* @__PURE__ */ new Map();
  days.forEach((day) => {
    const lines = /* @__PURE__ */ new Map();
    data.children.forEach(({ id }) => {
      const line = describe(getCustodySlots(id, day, schedules, data.overrides));
      if (line) lines.set(line, [...lines.get(line) ?? [], id]);
    });
    const today = /* @__PURE__ */ new Map();
    lines.forEach((childIds, line) => {
      const title = `${joined(childIds.map((id) => childName.get(id) ?? ""))} ${line}`;
      const running = open.get(title);
      const item = running ?? {
        uid: `custody-${formatLocalDateKey(day)}-${childIds[0]}`,
        title,
        firstDay: day,
        endDay: day
      };
      item.endDay = addDays(day, 1);
      if (!running) custody.push(item);
      today.set(title, item);
    });
    open = today;
  });
  return [...custody, ...activities];
}
var escaped = (value) => value.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");
function folded(line) {
  const rows = [];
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
var dateValue = (day) => formatLocalDateKey(day).replace(/-/g, "");
var momentValue = (at) => `${at.getUTCFullYear()}${pad(at.getUTCMonth() + 1)}${pad(at.getUTCDate())}T${pad(at.getUTCHours())}${pad(at.getUTCMinutes())}00Z`;
function buildCalendarFeed(data, now) {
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
      ..."firstDay" in item ? [
        `DTSTART;VALUE=DATE:${dateValue(item.firstDay)}`,
        `DTEND;VALUE=DATE:${dateValue(item.endDay)}`
      ] : [`DTSTART:${momentValue(item.start)}`, `DTEND:${momentValue(item.end)}`],
      `SUMMARY:${escaped(item.title)}`,
      ...item.location ? [`LOCATION:${escaped(item.location)}`] : [],
      `STATUS:${item.tentative ? "TENTATIVE" : "CONFIRMED"}`,
      `TRANSP:${item.busy ? "OPAQUE" : "TRANSPARENT"}`,
      "END:VEVENT"
    ]),
    "END:VCALENDAR"
  ];
  return `${lines.map(folded).join("\r\n")}\r
`;
}
export {
  FEED_NAME,
  buildCalendarFeed
};
