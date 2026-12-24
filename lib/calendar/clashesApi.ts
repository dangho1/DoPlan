import { Alert } from "react-native";
import { getLocale, translate } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { clashWindow, findClashes, type Clash, type ClashCandidate } from "./clashes";
import { formatLocalDateKey } from "./utils";

/**
 * Load the child's other activities around the candidate and return the ones
 * it overlaps (DOP-194). Declined activities never clash; pending ones do.
 * A failed lookup returns no clashes rather than blocking the save.
 */
export async function fetchClashes(
  childId: string,
  candidate: ClashCandidate,
  exclude: { eventId?: string; seriesId?: string } = {},
): Promise<Clash[]> {
  try {
    const { from, to } = clashWindow(candidate);

    let eventsQuery = supabase
      .from("calendar_events")
      .select("id, activity_name, start_time, end_time")
      .eq("child_id", childId)
      .neq("approval_status", "declined")
      .lt("start_time", to.toISOString())
      .gt("end_time", from.toISOString());
    if (exclude.eventId) eventsQuery = eventsQuery.neq("id", exclude.eventId);

    let seriesQuery = supabase
      .from("recurring_activities")
      .select("id, activity_name, start_time, end_time, days_of_week, recurrence, recurrence_start")
      .eq("child_id", childId)
      .neq("approval_status", "declined")
      .or("is_active.is.null,is_active.eq.true");
    if (exclude.seriesId) seriesQuery = seriesQuery.neq("id", exclude.seriesId);

    const [events, series] = await Promise.all([eventsQuery, seriesQuery]);
    if (events.error || series.error) return [];

    const seriesIds = (series.data ?? []).map((item) => item.id);
    const exceptions = seriesIds.length
      ? await supabase
          .from("recurring_activity_exceptions")
          .select("activity_id, occurrence_date, is_cancelled, start_time, end_time, activity_name")
          .in("activity_id", seriesIds)
          .gte("occurrence_date", formatLocalDateKey(from))
          .lt("occurrence_date", formatLocalDateKey(to))
      : { data: [] };

    return findClashes(candidate, {
      events: events.data ?? [],
      series: series.data ?? [],
      exceptions: exceptions.data ?? [],
    });
  } catch {
    return [];
  }
}

const formatClash = (clash: Clash) => {
  const locale = getLocale();
  const day = clash.start.toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short" });
  const time = (date: Date) => date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  return `${clash.name} · ${day} ${time(clash.start)}–${time(clash.end)}`;
};

/** "Fotboll · mon 21 Dec 15:00–16:00", at most three, then "+N more". */
export function describeClashes(clashes: Clash[], separator = "\n") {
  const shown = clashes.slice(0, 3).map(formatClash);
  if (clashes.length > 3) shown.push(translate("calendar.clashMore", { count: `${clashes.length - 3}` }));
  return shown.join(separator);
}

/**
 * Warn before writing something that double-books the child. Resolves true
 * when there is no clash or the user goes ahead anyway.
 */
export function confirmClashes(clashes: Clash[], goAheadLabel: string): Promise<boolean> {
  if (clashes.length === 0) return Promise.resolve(true);
  return new Promise((resolve) => {
    Alert.alert(
      translate("calendar.clashTitle"),
      translate("calendar.clashBody", { list: describeClashes(clashes) }),
      [
        { text: translate("common.cancel"), style: "cancel", onPress: () => resolve(false) },
        { text: goAheadLabel, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

/** The same for activities added together for several children. */
export async function fetchClashesForActivities(
  table: "calendar_events" | "recurring_activities",
  ids: readonly string[],
): Promise<Clash[]> {
  return (await Promise.all(ids.map((id) => fetchClashesForActivity(table, id)))).flat();
}

/**
 * Clashes for an activity that already exists, e.g. one waiting for the other
 * guardian's approval: looks it up, then checks it like a new one.
 */
export async function fetchClashesForActivity(
  table: "calendar_events" | "recurring_activities",
  id: string,
): Promise<Clash[]> {
  if (table === "calendar_events") {
    const { data } = await supabase
      .from("calendar_events")
      .select("child_id, start_time, end_time")
      .eq("id", id)
      .maybeSingle();
    if (!data?.child_id) return [];
    return fetchClashes(
      data.child_id,
      { kind: "event", start: new Date(data.start_time), end: new Date(data.end_time) },
      { eventId: id },
    );
  }

  const { data } = await supabase
    .from("recurring_activities")
    .select("child_id, start_time, end_time, days_of_week, recurrence, recurrence_start")
    .eq("id", id)
    .maybeSingle();
  if (!data?.child_id) return [];
  return fetchClashes(
    data.child_id,
    {
      kind: "series",
      schedule: data,
      startTime: data.start_time.slice(0, 5),
      endTime: data.end_time.slice(0, 5),
    },
    { seriesId: id },
  );
}
