import type { FamilyCalendarData } from "@/hooks/queries/useFamilyCalendar";
import { isOwnFeed } from "@/lib/calendar/calendarLink";
import { fromPhoneEvent, suggestedCalendarIds } from "@/lib/calendar/phoneCalendar";
import { getDaysInMonth } from "@/lib/calendar/utils";
import { translate } from "@/lib/i18n";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as Calendar from "expo-calendar";
import { useEffect, useMemo } from "react";
import { AppState, Platform } from "react-native";

/**
 * The phone's own calendar, shown next to the family's. It is read on the phone
 * each time and never sent to the server, so a co-parent cannot see it. The
 * choice is kept per account on this phone.
 */
export type PhoneCalendarSettings = {
  enabled: boolean;
  calendarIds: string[];
  /** Whether Home has asked. It asks once. */
  asked: boolean;
};

export const phoneCalendarSupported = Platform.OS === "ios" || Platform.OS === "android";

const OFF: PhoneCalendarSettings = { enabled: false, calendarIds: [], asked: false };
const storageKey = (userId: string) => `doplan-phone-calendar-${userId}`;
const settingsKey = (userId: string | undefined) => ["phoneCalendar", "settings", userId];
// Private, and read again in no time: never written to the cache on disk.
const meta = { persist: false };

export function usePhoneCalendarSettings(userId: string | undefined) {
  return useQuery({
    queryKey: settingsKey(userId),
    queryFn: async (): Promise<PhoneCalendarSettings> => {
      const stored = await AsyncStorage.getItem(storageKey(userId!));
      return stored ? { ...OFF, ...JSON.parse(stored) } : OFF;
    },
    enabled: phoneCalendarSupported && !!userId,
    staleTime: Infinity,
    meta,
  });
}

export function useSavePhoneCalendarSettings(userId: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (patch: Partial<PhoneCalendarSettings>) => {
      const next = {
        ...OFF,
        ...queryClient.getQueryData<PhoneCalendarSettings>(settingsKey(userId)),
        ...patch,
      };
      queryClient.setQueryData(settingsKey(userId), next);
      await AsyncStorage.setItem(storageKey(userId!), JSON.stringify(next));
    },
  });
}

/** Asks iOS or Android for access, then shows the calendars people write in themselves. */
export function useConnectPhoneCalendar(userId: string | undefined) {
  const queryClient = useQueryClient();
  const save = useSavePhoneCalendarSettings(userId);
  return useMutation({
    mutationFn: async (): Promise<boolean> => {
      const { granted } = await Calendar.requestCalendarPermissionsAsync();
      if (!granted) {
        await save.mutateAsync({ asked: true });
        return false;
      }
      const chosen =
        queryClient.getQueryData<PhoneCalendarSettings>(settingsKey(userId))?.calendarIds ?? [];
      const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
      await save.mutateAsync({
        enabled: true,
        asked: true,
        calendarIds: chosen.length > 0 ? chosen : suggestedCalendarIds(calendars),
      });
      await queryClient.invalidateQueries({ queryKey: ["phoneCalendar", "calendars"] });
      return true;
    },
  });
}

/** Null when the phone does not let the app read them. */
export function usePhoneCalendars(enabled: boolean) {
  return useQuery({
    queryKey: ["phoneCalendar", "calendars"],
    queryFn: async () => {
      if (!(await Calendar.getCalendarPermissionsAsync()).granted) return null;
      const calendars = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
      return calendars.filter((calendar) => !isOwnFeed(calendar)).map(({ id, title, color, source }) => ({
        id,
        title,
        color,
        account: source?.name ?? "",
      }));
    },
    enabled: phoneCalendarSupported && enabled,
    meta,
  });
}

/** The family's calendar for a month, with your phone's events among your own. */
export function useWithPhoneEvents(
  data: FamilyCalendarData,
  userId: string | undefined,
  month: Date,
  show = true,
): FamilyCalendarData {
  const { data: settings } = usePhoneCalendarSettings(userId);
  const ids = settings?.enabled ? settings.calendarIds : [];
  const { data: phoneEvents } = useQuery({
    queryKey: [
      "phoneCalendar",
      "events",
      userId,
      `${month.getFullYear()}-${month.getMonth()}`,
      [...ids].sort().join(","),
    ],
    queryFn: async () => {
      if (!(await Calendar.getCalendarPermissionsAsync()).granted) return [];
      // A calendar can have been removed from the phone since it was chosen.
      const existing = await Calendar.getCalendarsAsync(Calendar.EntityTypes.EVENT);
      const readable = ids.filter((id) => existing.some((calendar) => calendar.id === id && !isOwnFeed(calendar)));
      if (readable.length === 0) return [];
      const days = getDaysInMonth(month);
      const last = days[days.length - 1].date;
      const events = await Calendar.getEventsAsync(
        readable,
        days[0].date,
        new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1),
      );
      return events.flatMap(
        (event) =>
          fromPhoneEvent(event, translate("calendar.event"), Platform.OS === "android") ?? [],
      );
    },
    enabled: phoneCalendarSupported && show && ids.length > 0,
    meta,
  });

  return useMemo(
    () =>
      show && ids.length > 0 && phoneEvents?.length
        ? { ...data, events: [...data.events, ...phoneEvents] }
        : data,
    [data, ids.length, phoneEvents, show],
  );
}

/** Reads the phone's calendar again whenever the app comes back to the front. */
export function usePhoneCalendarRefresh() {
  const queryClient = useQueryClient();
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      void queryClient.invalidateQueries({ queryKey: ["phoneCalendar", "events"] });
      void queryClient.invalidateQueries({ queryKey: ["phoneCalendar", "calendars"] });
    });
    return () => subscription.remove();
  }, [queryClient]);
}

/** Opens an event in the phone's calendar, where it can also be deleted. */
export function useOpenPhoneEvent() {
  const queryClient = useQueryClient();
  return async (id: string, start: string) => {
    await Calendar.openEventInCalendarAsync(
      { id, instanceStartDate: start },
      { allowsEditing: false },
    );
    // On iOS it opens on top of the app, which therefore never left the front.
    await queryClient.invalidateQueries({ queryKey: ["phoneCalendar", "events"] });
  };
}
