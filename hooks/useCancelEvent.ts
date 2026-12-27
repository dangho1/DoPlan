import type { AgendaEvent } from "@/components/calendar/DayAgenda";
import { showToast } from "@/components/ui";
import { useKidChildIds } from "@/hooks/queries/useKids";
import { useTheme } from "@/hooks/useTheme";
import { cancelledType, restoredType } from "@/lib/calendar/cancelled";
import { useLanguage } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import { useQueryClient } from "@tanstack/react-query";
import { Alert } from "react-native";

type What = {
  name: string;
  /** The rows of everyone it is for. */
  ids: string[];
  /** The one day of something that repeats, `YYYY-MM-DD`. */
  date?: string;
  type?: string | null;
};

/** Calls off an event or one day of what repeats, or lets it take place again. */
export function useSetCancelled() {
  const queryClient = useQueryClient();
  const { t } = useLanguage();

  const setCancelled = async (what: What, cancelled: boolean, onDone?: () => void) => {
    const { data } = await supabase.auth.getSession();
    const userId = data.session?.user.id;
    if (!userId) return;

    const { error } = what.date
      ? await supabase.from("recurring_activity_exceptions").upsert(
          // A name or time changed for the day is left as it is.
          what.ids.map((activity_id) => ({
            activity_id,
            occurrence_date: what.date!,
            user_id: userId,
            is_cancelled: cancelled,
          })),
          { onConflict: "activity_id,occurrence_date" },
        )
      : await supabase
          .from("calendar_events")
          .update({ event_type: cancelled ? cancelledType(what.type) : restoredType(what.type) })
          .in("id", what.ids);
    if (error) {
      console.error("Error calling off:", error);
      Alert.alert(t("common.saveFailed"), t("common.tryAgain"));
      return;
    }

    onDone?.();
    void queryClient.invalidateQueries({ queryKey: ["familyCalendar"] });
    void queryClient.invalidateQueries({ queryKey: ["upcomingEvents"] });
    showToast(
      t(cancelled ? "calendar.nowCancelled" : "calendar.nowOn", { name: what.name }),
      cancelled
        ? { label: t("common.undo"), onPress: () => void setCancelled(what, false, onDone) }
        : undefined,
    );
  };
  return setCancelled;
}

/** What holding an event in a list does, or nothing where it cannot be called off. */
export function useHoldToCancel() {
  const setCancelled = useSetCancelled();
  const kidOf = useKidChildIds();
  const { colors } = useTheme();
  const { t } = useLanguage();

  return (event: AgendaEvent) => {
    const { source } = event;
    if (
      event.isBreak ||
      event.isPending ||
      event.isDeclined ||
      event.isLapsed ||
      event.isWaiting ||
      source.phone_event_id ||
      event.people.some(({ childId }) => kidOf.includes(childId))
    ) {
      return undefined;
    }
    const cancelled = !event.isCancelled;
    return {
      label: t(cancelled ? "calendar.cancelIt" : "calendar.resumeIt"),
      color: cancelled ? colors.danger : colors.primary,
      onHeld: () =>
        void setCancelled(
          {
            name: event.title,
            ids: event.people.map(({ rowId }) => rowId),
            date: source.recurrenceDate,
            type: source.event_type,
          },
          cancelled,
        ),
    };
  };
}
