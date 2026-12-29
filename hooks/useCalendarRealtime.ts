import type { ChildGuardian } from "@/hooks/queries/useChildInvites";
import type { FamilyCalendarData } from "@/hooks/queries/useFamilyCalendar";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { supabase } from "@/lib/supabase";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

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
    const refreshCalendar = () => {
      void queryClient.invalidateQueries({ queryKey: ["familyCalendar"] });
      void queryClient.invalidateQueries({ queryKey: ["changes"] });
    };
    const refreshEvents = () => {
      refreshCalendar();
      void queryClient.invalidateQueries({ queryKey: ["activities"] });
      void queryClient.invalidateQueries({ queryKey: ["upcomingEvents"] });
      void queryClient.invalidateQueries({ queryKey: ["pendingActivities"] });
      void queryClient.invalidateQueries({ queryKey: ["answeredRequests"] });
    };
    const refreshCustodyRequests = () => {
      void queryClient.invalidateQueries({ queryKey: ["custodyOverrideRequests"] });
      void queryClient.invalidateQueries({ queryKey: ["custodyScheduleProposals"] });
      void queryClient.invalidateQueries({ queryKey: ["lapsedRequests"] });
      void queryClient.invalidateQueries({ queryKey: ["answeredRequests"] });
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
        refreshEvents();
        refreshCustodyRequests();
      }
    });

    // On its own: until without_schedule.sql has been run there is nothing to
    // listen to, and that must not stop the others.
    const links = supabase
      .channel(`links-${userId}-${Date.now()}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "user_children" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["childGuardians"] });
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
      void supabase.removeChannel(links);
    };
  }, [queryClient, userId]);
}
