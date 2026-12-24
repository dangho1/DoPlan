import { activitiesQuery } from "@/hooks/queries/useActivities";
import { useChildren } from "@/hooks/queries/useChildren";
import { contactsQuery } from "@/hooks/queries/useContacts";
import { conversationQuery, useConversations } from "@/hooks/queries/useConversations";
import { expensesQuery } from "@/hooks/queries/useExpenses";
import { familyCalendarQuery } from "@/hooks/queries/useFamilyCalendar";
import { messagesQuery } from "@/hooks/queries/useMessages";
import { upcomingEventsQuery } from "@/hooks/queries/useUpcomingEvents";
import { useIsOffline } from "@/lib/network";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";

/** Data this fresh is good enough to have along without internet. */
const FRESH_MS = 6 * 60 * 60 * 1000;
const MONTHS_AHEAD = 2;
const CHATS = 8;
/** Lets what is on screen load first. */
const START_AFTER_MS = 4000;

/**
 * Loads the coming months, the latest chats and each child's pages while there
 * is internet, so they open without it even if nobody looked at them before.
 */
export function usePrepareOffline(userId: string | undefined) {
  const queryClient = useQueryClient();
  const offline = useIsOffline();
  const { data: children } = useChildren(userId);
  const { data: conversations } = useConversations(userId);
  const childKey = children?.map((child) => child.id).join(",") ?? "";
  const chatKey =
    conversations
      ?.slice(0, CHATS)
      .map((chat) => chat.conversation_id)
      .join(",") ?? "";

  useEffect(() => {
    if (!userId || offline) return;
    let stopped = false;
    const load = async () => {
      const today = new Date();
      for (let ahead = 0; ahead <= MONTHS_AHEAD && !stopped; ahead++) {
        const month = new Date(today.getFullYear(), today.getMonth() + ahead, 1);
        await queryClient.prefetchQuery({
          ...familyCalendarQuery(userId, undefined, month),
          staleTime: FRESH_MS,
        });
      }
      for (const id of childKey.split(",").filter(Boolean)) {
        if (stopped) return;
        await Promise.all([
          queryClient.prefetchQuery({ ...activitiesQuery(id), staleTime: FRESH_MS }),
          queryClient.prefetchQuery({ ...contactsQuery(id), staleTime: FRESH_MS }),
          queryClient.prefetchQuery({ ...expensesQuery(id), staleTime: FRESH_MS }),
          queryClient.prefetchQuery({ ...upcomingEventsQuery(id), staleTime: FRESH_MS }),
        ]);
      }
      for (const id of chatKey.split(",").filter(Boolean)) {
        if (stopped) return;
        const chat = await queryClient
          .fetchQuery({ ...conversationQuery(id, userId), staleTime: FRESH_MS })
          .catch(() => null);
        if (!chat) continue;
        const friendId = chat.participant_ids.find((participant) => participant !== userId) ?? "";
        await queryClient.prefetchQuery({
          ...messagesQuery(userId, friendId, id, undefined, "", 0, chat.cleared_at ?? null),
          staleTime: FRESH_MS,
        });
      }
    };
    const timer = setTimeout(() => void load().catch(() => undefined), START_AFTER_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [chatKey, childKey, offline, queryClient, userId]);
}
