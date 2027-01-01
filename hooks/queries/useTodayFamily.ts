import { supabase } from "@/lib/supabase";
import { indexOccurrenceExceptions } from "@/lib/calendar/exceptions";
import { fetchOccurrenceExceptions } from "@/lib/calendar/exceptionsApi";
import { groupSentTogether } from "@/lib/sentTogether";
import { PERSONAL_ID } from "@/lib/calendar/personal";
import { nextSearchHit } from "@/lib/calendar/eventSearch";
import { useEffect, useState } from "react";
import { translate, type TranslationKey } from "@/lib/i18n";
import { useQuery } from "@tanstack/react-query";

type ChildRef = { id: string; name: string; color: string | null };

const dayKey = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate(),
  ).padStart(2, "0")}`;

export type FamilySearchResults = {
  children: ChildRef[];
  events: { id: string; name: string; childId: string; childName: string; startTime: string; recurring: boolean }[];
  contacts: { id: string; name: string; role: string | null; childId: string; childName: string }[];
};

/**
 * Global search over the signed-in family (children, events, contacts), and
 * your own events, which have `PERSONAL_ID` for a child.
 */
export function useFamilySearch(
  userId: string | undefined,
  children: ChildRef[],
  term: string,
  includeChildren = true,
) {
  const childIds = children.map((child) => child.id);
  const input = term.trim();
  const [query, setQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setQuery(input), 250);
    return () => clearTimeout(timer);
  }, [input]);

  const result = useQuery({
    queryKey: ["familySearch", userId, children, query, includeChildren],
    queryFn: async (): Promise<FamilySearchResults> => {
      const now = new Date();
      const pattern = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
      const mine = [
        `and(child_id.is.null,user_id.eq.${userId!})`,
        ...(childIds.length > 0 ? [`child_id.in.(${childIds.join(",")})`] : []),
      ].join(",");
      const events = () =>
        supabase
          .from("calendar_events")
          .select("id, activity_name, child_id, start_time, created_at")
          .or(mine)
          .ilike("activity_name", pattern);
      const [upcoming, past, series, contactsResult] = await Promise.all([
        events().gte("start_time", now.toISOString()).order("start_time").limit(8),
        events().lt("start_time", now.toISOString()).order("start_time", { ascending: false }).limit(8),
        supabase
          .from("recurring_activities")
          .select("*")
          .or(mine)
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
      const repeating = series.data.map((row) => ({
        ...row,
        child_id: row.child_id ?? PERSONAL_ID,
      }));
      const exceptions = indexOccurrenceExceptions(await fetchOccurrenceExceptions(
        repeating, dayKey(now), dayKey(end),
      ));

      const nameFor = (childId: string | null) =>
        childId === null || childId === PERSONAL_ID
          ? translate("personal.me")
          : (children.find((child) => child.id === childId)?.name ?? "");
      const recurring = repeating.flatMap((activity) => {
        const hit = nextSearchHit(activity, query, exceptions, now);
        return hit
          ? [{ ...hit, childName: nameFor(hit.childId), sentAt: activity.created_at }]
          : [];
      });
      const oneOff = (event: typeof upcoming.data[number]) => ({
        id: event.id,
        name: event.activity_name ?? "",
        childId: event.child_id ?? PERSONAL_ID,
        childName: nameFor(event.child_id),
        startTime: event.start_time,
        recurring: false,
        sentAt: event.created_at,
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
        // One added for several children is one event.
        events: groupSentTogether([...future, ...past.data.map(oneOff)], (event) =>
          event.sentAt ? JSON.stringify([event.sentAt, event.name, event.startTime]) : null,
        ).map(([event, ...others]) => ({
          ...event,
          childName: [...new Set([event, ...others].map(({ childName }) => childName.trim()))].join(
            ", ",
          ),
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
    enabled: input === query && query.length >= 2 && !!userId,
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
