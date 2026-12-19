import { supabase } from "@/lib/supabase";
import { getChildCalendarColor } from "@/constants/ChildColors";
import { indexOccurrenceExceptions, resolveOccurrence } from "@/lib/calendar/exceptions";
import { fetchOccurrenceExceptions } from "@/lib/calendar/exceptionsApi";
import { activityOccursOnDate } from "@/lib/calendar/utils";
import { nextSearchHit } from "@/lib/calendar/eventSearch";
import { useEffect, useState } from "react";
import { getLocale, translate } from "@/lib/i18n";
import type { TranslationKey } from "@/lib/i18n";
import { useQuery } from "@tanstack/react-query";

export type TodayItem = {
  childId: string;
  childName: string;
  childColor: string | null;
  events: { id: string; name: string; start: string; end: string }[];
  custodyLabel: string | null;
};

type ChildRef = { id: string; name: string; color: string | null };

const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;

const timeOf = (value: string) =>
  value.includes("T")
    ? new Date(value).toLocaleTimeString(getLocale(), {
        hour: "2-digit",
        minute: "2-digit",
      })
    : value.slice(0, 5);

/**
 * One day across every child: calendar events, weekly activities, custody.
 * The cache key stays "todayFamily" for every day, so whatever refreshes today
 * refreshes tomorrow as well.
 */
export function useFamilyDay(children: ChildRef[], date: Date) {
  const childIds = children.map((child) => child.id);
  const dateKey = dayKey(date);

  return useQuery({
    queryKey: ["todayFamily", children, dateKey],
    queryFn: async () => {
      const start = new Date(
        date.getFullYear(),
        date.getMonth(),
        date.getDate(),
      );
      const end = new Date(start);
      end.setDate(end.getDate() + 1);

      const [eventsResult, activitiesResult, overridesResult] =
        await Promise.all([
          supabase
            .from("calendar_events")
            .select("id, activity_name, start_time, end_time, child_id")
            .in("child_id", childIds)
            .gte("start_time", start.toISOString())
            .lt("start_time", end.toISOString())
            .order("start_time"),
          supabase
            .from("recurring_activities")
            .select("*")
            .in("child_id", childIds)
            .eq("is_active", true),
          supabase
            .from("custody_overrides")
            .select("child_id, assigned_label, assigned_user_id")
            .eq("date", dateKey)
            .in("child_id", childIds),
        ]);

      if (eventsResult.error) throw eventsResult.error;
      if (activitiesResult.error) throw activitiesResult.error;

      const exceptions = indexOccurrenceExceptions(
        await fetchOccurrenceExceptions(
          (activitiesResult.data ?? []).map((activity) => activity.id),
          dateKey,
          dateKey,
        ),
      );

      const overrides = new Map(
        (overridesResult.data ?? []).map((row) => [
          row.child_id,
          row.assigned_label ?? translate("custody.aGuardian"),
        ]),
      );

      const items: TodayItem[] = children.map((child) => {
        const oneOff = (eventsResult.data ?? [])
          .filter((event) => event.child_id === child.id)
          .map((event) => ({
            id: event.id,
            name: event.activity_name ?? translate("calendar.event"),
            start: timeOf(event.start_time),
            end: timeOf(event.end_time),
          }));

        const recurring = (activitiesResult.data ?? [])
          .filter(
            (activity) =>
              activity.child_id === child.id &&
              activityOccursOnDate(activity, date),
          )
          .flatMap((activity) => {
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
            return occurrence
              ? [{ id: `recurring-${activity.id}`, ...occurrence }]
              : [];
          });

        return {
          childId: child.id,
          childName: child.name,
          childColor: getChildCalendarColor(child.id, child.color),
          events: [...oneOff, ...recurring].sort((a, b) =>
            a.start.localeCompare(b.start),
          ),
          custodyLabel: overrides.get(child.id) ?? null,
        };
      });

      return items;
    },
    enabled: childIds.length > 0,
    staleTime: 60 * 1000,
  });
}

export type FamilySearchResults = {
  children: ChildRef[];
  events: { id: string; name: string; childId: string; childName: string; startTime: string; recurring: boolean }[];
  contacts: { id: string; name: string; role: string | null; childId: string; childName: string }[];
};

/** Global search over the signed-in family (children, events, contacts). */
export function useFamilySearch(children: ChildRef[], term: string, includeChildren = true) {
  const childIds = children.map((child) => child.id);
  const input = term.trim();
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input), 250);
    return () => clearTimeout(timer);
  }, [input]);

  const result = useQuery({
    queryKey: ["familySearch", children, query, includeChildren],
    queryFn: async (): Promise<FamilySearchResults> => {
      const now = new Date();
      const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
      const events = () =>
        supabase
          .from("calendar_events")
          .select("id, activity_name, child_id, start_time")
          .in("child_id", childIds)
          .ilike("activity_name", pattern);
      const [upcoming, past, series, contactsResult] = await Promise.all([
        events().gte("start_time", now.toISOString()).order("start_time").limit(8),
        events().lt("start_time", now.toISOString()).order("start_time", { ascending: false }).limit(8),
        supabase
          .from("recurring_activities")
          .select("*")
          .in("child_id", childIds)
          .eq("is_active", true),
        supabase
          .from("contacts")
          .select("id, name, role, child_id")
          .in("child_id", childIds)
          .ilike("name", pattern)
          .limit(8),
      ]);

      if (upcoming.error) throw upcoming.error;
      if (past.error) throw past.error;
      if (series.error) throw series.error;

      const end = new Date(now);
      end.setDate(end.getDate() + 366);
      const exceptions = indexOccurrenceExceptions(await fetchOccurrenceExceptions(
        series.data.map((activity) => activity.id), dayKey(now), dayKey(end),
      ));

      const nameFor = (childId: string | null) =>
        children.find((child) => child.id === childId)?.name ?? "";
      const recurring = series.data.flatMap((activity) => {
        const hit = nextSearchHit(activity, query, exceptions, now);
        return hit ? [{ ...hit, childName: nameFor(hit.childId) }] : [];
      });
      const oneOff = (event: typeof upcoming.data[number]) => ({
        id: event.id,
        name: event.activity_name ?? "",
        childId: event.child_id ?? "",
        childName: nameFor(event.child_id),
        startTime: event.start_time,
        recurring: false,
      });
      const future = [...upcoming.data.map(oneOff), ...recurring].sort(
        (a, b) => Date.parse(a.startTime) - Date.parse(b.startTime),
      );

      const matchedChildren = includeChildren
        ? children.filter((child) => child.name.toLowerCase().includes(query.toLowerCase()))
        : [];
      if (contactsResult.error && !future.length && !past.data.length && !matchedChildren.length)
        throw contactsResult.error;
      return {
        children: matchedChildren,
        events: [...future, ...past.data.map(oneOff)],
        contacts: (contactsResult.data ?? []).map((contact) => ({
          id: contact.id,
          name: contact.name,
          role: contact.role,
          childId: contact.child_id,
          childName: nameFor(contact.child_id),
        })),
      };
    },
    enabled: input === query && query.length >= 2 && childIds.length > 0,
    staleTime: 0,
    retry: 1,
  });
  const data = input === query && input.length >= 2 ? result.data : undefined;
  let message: TranslationKey | null = null;
  if (input.length < 2) message = "home.searchMin";
  else if (!childIds.length) message = "activities.noMatches";
  else if (input !== query || result.isLoading) message = "home.searching";
  else if (result.isError) message = "home.searchFailed";
  else if (!data?.children.length && !data?.events.length && !data?.contacts.length)
    message = "activities.noMatches";
  return { data, message };
}
