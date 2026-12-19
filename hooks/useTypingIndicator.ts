import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { translate } from "@/lib/i18n";

const TYPING_TIMEOUT_MS = 3000;
const TYPING_THROTTLE_MS = 1500;

/**
 * Ephemeral typing state over Supabase Realtime broadcast (DOP-106). Nothing is
 * persisted: the channel only exists while the chat is open, and a user drops
 * out of the label as soon as they stop typing for a few seconds.
 */
export function useTypingIndicator(
  conversationId: string | undefined,
  userId: string | undefined,
  displayName: string | undefined,
) {
  const [typingUsers, setTypingUsers] = useState<Record<string, string>>({});
  const channelRef = useRef<RealtimeChannel | null>(null);
  const lastSentRef = useRef(0);
  const timeoutsRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    if (!conversationId || !userId) return;

    const channel = supabase.channel(`typing:${conversationId}`, {
      config: { broadcast: { self: false } },
    });

    channel.on("broadcast", { event: "typing" }, ({ payload }) => {
      const typingUserId = payload?.userId as string | undefined;
      if (!typingUserId || typingUserId === userId) return;

      setTypingUsers((current) => ({
        ...current,
        [typingUserId]: (payload?.name as string) || translate("chat.someone"),
      }));

      if (timeoutsRef.current[typingUserId]) {
        clearTimeout(timeoutsRef.current[typingUserId]);
      }
      timeoutsRef.current[typingUserId] = setTimeout(() => {
        setTypingUsers((current) => {
          const next = { ...current };
          delete next[typingUserId];
          return next;
        });
        delete timeoutsRef.current[typingUserId];
      }, TYPING_TIMEOUT_MS);
    });

    channel.subscribe();
    channelRef.current = channel;
    const timeouts = timeoutsRef.current;

    return () => {
      Object.values(timeouts).forEach(clearTimeout);
      timeoutsRef.current = {};
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [conversationId, userId]);

  const notifyTyping = useCallback(() => {
    if (!userId || !channelRef.current) return;

    const now = Date.now();
    if (now - lastSentRef.current < TYPING_THROTTLE_MS) return;
    lastSentRef.current = now;

    channelRef.current.send({
      type: "broadcast",
      event: "typing",
      payload: { userId, name: displayName || "" },
    });
  }, [displayName, userId]);

  const typingLabel = Object.values(typingUsers).join(", ");

  return { typingLabel, notifyTyping };
}
