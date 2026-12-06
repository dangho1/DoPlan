import { supabase } from "@/lib/supabase";
import { indexOccurrenceExceptions, resolveOccurrence } from "@/lib/calendar/exceptions";
import { fetchOccurrenceExceptions } from "@/lib/calendar/exceptionsApi";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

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
    ? new Date(value).toLocaleTimeString(undefined, {
        hour: "2-digit",
        minute: "2-digit",
      })
    : value.slice(0, 5);

/** Today across every child: calendar events, weekly activities, custody. */
export function useTodayFamily(children: ChildRef[]) {
  const queryClient = useQueryClient();
  const childIds = children.map((child) => child.id);
  const childKey = [...childIds].sort().join(",");
  const today = new Date();
  const dateKey = dayKey(today);

  // Refetch the Today summary the moment any of its source tables change, so a
  // co-parent's update appears immediately instead of after the 60s stale
  // window. Requires the tables in supabase/realtime_today.sql.
  useEffect(() => {
    if (!childKey) return;
    const instanceId = `${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const channel = supabase
      .channel(`today_family_${instanceId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "calendar_events" },
        () => queryClient.invalidateQueries({ queryKey: ["todayFamily"] }),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "recurring_activities" },
        () => queryClient.invalidateQueries({ queryKey: ["todayFamily"] }),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "custody_overrides" },
        () => queryClient.invalidateQueries({ queryKey: ["todayFamily"] }),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "recurring_activity_exceptions" },
        () => queryClient.invalidateQueries({ queryKey: ["todayFamily"] }),
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient, childKey]);

  return useQuery({
    queryKey: ["todayFamily", childKey, dateKey],
    queryFn: async () => {
      const start = new Date(
        today.getFullYear(),
        today.getMonth(),
        today.getDate(),
      );
      const end = new Date(start);
      end.setDate(end.getDate() + 1);

      const weekday = (today.getDay() + 6) % 7;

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
            .select("id, activity_name, start_time, end_time, child_id, days_of_week")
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
          row.assigned_label ?? "A guardian",
        ]),
      );

      const items: TodayItem[] = children.map((child) => {
        const oneOff = (eventsResult.data ?? [])
          .filter((event) => event.child_id === child.id)
          .map((event) => ({
            id: event.id,
            name: event.activity_name ?? "Event",
            start: timeOf(event.start_time),
            end: timeOf(event.end_time),
          }));

        const recurring = (activitiesResult.data ?? [])
          .filter(
            (activity) =>
              activity.child_id === child.id &&
              activity.days_of_week?.includes(weekday),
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
          childColor: child.color,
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
  events: { id: string; name: string; childId: string; childName: string }[];
  contacts: { id: string; name: string; role: string | null; childId: string; childName: string }[];
};

/** Global search over the signed-in family (children, events, contacts). */
export function useFamilySearch(children: ChildRef[], term: string) {
  const childIds = children.map((child) => child.id);
  const query = term.trim();

  return useQuery({
    queryKey: ["familySearch", [...childIds].sort().join(","), query],
    queryFn: async (): Promise<FamilySearchResults> => {
      const [eventsResult, contactsResult] = await Promise.all([
        supabase
          .from("calendar_events")
          .select("id, activity_name, child_id")
          .in("child_id", childIds)
          .ilike("activity_name", `%${query}%`)
          .limit(8),
        supabase
          .from("contacts")
          .select("id, name, role, child_id")
          .in("child_id", childIds)
          .ilike("name", `%${query}%`)
          .limit(8),
      ]);

      if (eventsResult.error) throw eventsResult.error;
      if (contactsResult.error) throw contactsResult.error;

      const nameFor = (childId: string | null) =>
        children.find((child) => child.id === childId)?.name ?? "Child";

      return {
        children: children.filter((child) =>
          child.name.toLowerCase().includes(query.toLowerCase()),
        ),
        events: (eventsResult.data ?? []).map((event) => ({
          id: event.id,
          name: event.activity_name ?? "Event",
          childId: event.child_id ?? "",
          childName: nameFor(event.child_id),
        })),
        contacts: (contactsResult.data ?? []).map((contact) => ({
          id: contact.id,
          name: contact.name,
          role: contact.role,
          childId: contact.child_id,
          childName: nameFor(contact.child_id),
        })),
      };
    },
    enabled: query.length >= 2 && childIds.length > 0,
    staleTime: 30 * 1000,
  });
}
