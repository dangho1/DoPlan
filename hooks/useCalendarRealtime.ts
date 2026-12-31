import { MY_INVITES_KEY, type ChildGuardian } from "@/hooks/queries/useChildInvites";
import type { FamilyCalendarData } from "@/hooks/queries/useFamilyCalendar";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { supabase } from "@/lib/supabase";
import { useQueryClient, type Query } from "@tanstack/react-query";
import { useEffect } from "react";
import { AppState } from "react-native";

/** Who shares a child is not told live, so it is asked for now and then. */
const ASK_MS = 20 * 1000;
/** What was loaded this lately is not loaded again because the connection is up. */
const JUST_LOADED_MS = 5000;

const isOlder = ({ state }: Query) =>
  state.fetchStatus !== "fetching" && Date.now() - state.dataUpdatedAt > JUST_LOADED_MS;

/** Who is linked to which child, as far as this answer tells. Null for other data. */
const linksIn = (key: readonly unknown[], data: unknown): string | null => {
  if (key[0] === "childGuardians") {
    return JSON.stringify(
      Object.entries((data ?? {}) as Record<string, ChildGuardian[]>)
        .flatMap(([childId, list]) => list.map(({ userId, name }) => [childId, userId, name].join()))
        .sort(),
    );
  }
  if (key[0] === "familyCalendar" && key[2] === "all") {
    const { guardians = [] } = (data ?? {}) as Partial<FamilyCalendarData>;
    return JSON.stringify(guardians.map(({ id, name }) => [id, name].join()).sort());
  }
  return null;
};

/**
 * The calendar and the profile look up the parents each on their own. When one
 * of them hears that somebody has joined, left or changed name, the other asks
 * again too, so that no page is behind.
 */
function useSameParentsEverywhere() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const cache = queryClient.getQueryCache();
    const known = new Map<string, string>();
    for (const query of cache.getAll()) {
      const links = query.state.data === undefined ? null : linksIn(query.queryKey, query.state.data);
      if (links !== null) known.set(query.queryHash, links);
    }
    return cache.subscribe((event) => {
      if (event.type !== "updated" || event.action.type !== "success") return;
      const { queryHash, queryKey, state } = event.query;
      const links = linksIn(queryKey, state.data);
      if (links === null) return;
      const before = known.get(queryHash);
      known.set(queryHash, links);
      if (before === undefined || before === links) return;
      const other = queryKey[0] === "childGuardians" ? "familyCalendar" : "childGuardians";
      // Not in the middle of saving this answer.
      setTimeout(() => void queryClient.invalidateQueries({ queryKey: [other] }), 0);
    });
  }, [queryClient]);
}

/** Keeps the calendar, the bell and the number of unread messages up to date. */
export function useCalendarRealtime() {
  const { data: user } = useCurrentUser();
  const userId = user?.id;
  const queryClient = useQueryClient();
  useSameParentsEverywhere();

  useEffect(() => {
    if (!userId) return;

    const channel = supabase.channel(`calendar-updates-${userId}-${Date.now()}`);
    const watch = (table: string, refresh: () => void) => {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
    };
    const refresh = (keys: readonly string[], predicate?: (query: Query) => boolean) => {
      for (const key of keys) void queryClient.invalidateQueries({ queryKey: [key], predicate });
    };
    const CALENDAR = ["familyCalendar", "changes"];
    const EVENTS = [...CALENDAR, "activities", "upcomingEvents", "pendingActivities", "answeredRequests"];
    const CUSTODY = [
      "custodyOverrideRequests",
      "custodyScheduleProposals",
      "lapsedRequests",
      "answeredRequests",
    ];
    const refreshCalendar = () => refresh(CALENDAR);
    const refreshEvents = () => refresh(EVENTS);
    const askWhoShares = () => {
      if (AppState.currentState !== "active") return;
      for (const queryKey of [MY_INVITES_KEY, ["childGuardians"]]) {
        void queryClient.invalidateQueries({ queryKey }, { cancelRefetch: false });
      }
    };
    const refreshCustodyRequests = () => {
      refresh(CUSTODY);
      // An answer about how the children live may come with who shares them.
      askWhoShares();
    };

    for (const table of ["calendar_events", "recurring_activities", "recurring_activity_exceptions"]) {
      watch(table, refreshEvents);
    }

    watch("messages", () => {
      void queryClient.invalidateQueries({ queryKey: ["conversations"] });
    });
    watch("custody_overrides", refreshCalendar);
    watch("custody_schedules", refreshCalendar);
    watch("custody_override_requests", refreshCustodyRequests);
    watch("custody_schedule_change_requests", refreshCustodyRequests);
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") {
        // Something may have happened before it was listening.
        refresh([...new Set([...EVENTS, ...CUSTODY])], isOlder);
      }
    });
    const timer = setInterval(askWhoShares, ASK_MS);

    return () => {
      clearInterval(timer);
      void supabase.removeChannel(channel);
    };
  }, [queryClient, userId]);
}
