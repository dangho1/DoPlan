import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { calendarLink } from "@/lib/calendar/calendarLink";
import { env } from "@/lib/env";
import { getLanguage } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const linkKey = (userId: string | undefined) => ["calendarLink", userId];

/** Thrown when the server part of the link is not there yet. */
export class CalendarLinkNotReady extends Error {}

/** The private link that shows DoPlan in other calendars, or null when it is off. */
export function useCalendarLink(userId: string | undefined) {
  return useQuery({
    queryKey: linkKey(userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("calendar_links")
        .select("token")
        .eq("user_id", userId!)
        .maybeSingle();
      // Before calendar_links.sql has been run it is simply off.
      if (error?.code === "PGRST205" || error?.code === "42P01") return null;
      if (error) throw error;
      return data ? calendarLink(env.supabaseUrl, data.token) : null;
    },
    enabled: !!userId,
    // It is a key to the calendar, so it is not written to the cache on disk.
    meta: { persist: false },
  });
}

/** Turns the link on or off, or replaces it so that the old one stops working. */
export function useSetCalendarLink(userId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (action: "on" | "new" | "off") => {
      const set = async (next: typeof action) => {
        const { data, error } = await supabase.rpc("set_calendar_link", {
          p_action: next,
          p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          p_language: getLanguage(),
        });
        if (isNotInstalled(error)) throw new CalendarLinkNotReady();
        if (error) throw error;
        return data;
      };
      const token = await set(action);
      if (!token) return null;
      const link = calendarLink(env.supabaseUrl, token);
      // The function that answers the link is put up separately.
      if ((await fetch(link, { method: "HEAD" })).status === 404) {
        await set("off");
        throw new CalendarLinkNotReady();
      }
      return link;
    },
    onSuccess: (link) => queryClient.setQueryData(linkKey(userId), link),
    onError: () => queryClient.invalidateQueries({ queryKey: linkKey(userId) }),
  });
}
