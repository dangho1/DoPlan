import { goBack } from "@/lib/goBack";
import { Ionicons } from "@expo/vector-icons";
import { getEventRange } from "@/lib/calendar/eventDays";
import { getLocale, useLanguage } from "@/lib/i18n";
import { openPlace } from "@/lib/openLink";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";
import {
  AppText,
  LinkedText,
  Button,
  Card,
  Screen,
  ScreenHeader,
} from "@/components/ui";
import { GuestLink, GuestList, type GuestEvent } from "@/components/calendar/EventGuests";
import { useTheme } from "@/hooks/useTheme";
import { supabase } from "@/lib/supabase";

type SharedEvent = {
  id: string;
  child_id: string | null;
  activity_name: string | null;
  start_time: string;
  end_time: string;
  location: string | null;
  notes: string | null;
  children: { name: string } | null;
};

/** Universal-link landing page for `/event/<id>` (DOP-118). */
export default function SharedEventScreen() {
  const { t } = useLanguage();
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [event, setEvent] = useState<SharedEvent | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    supabase
      .from("calendar_events")
      .select("id, child_id, activity_name, start_time, end_time, location, notes, children(name)")
      .eq("id", id)
      .maybeSingle()
      .then(({ data }) => {
        if (cancelled) return;
        setEvent((data as unknown as SharedEvent) ?? null);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id]);

  const guestEvent = (shared: SharedEvent): GuestEvent => ({
    ...shared,
    ids: [shared.id],
    title: shared.activity_name || t("calendar.event"),
  });

  const formatRange = () => {
    if (!event) return "";
    const start = new Date(event.start_time);
    const end = new Date(event.end_time);
    const range = getEventRange(event);
    const date = start.toLocaleDateString(getLocale(), {
      weekday: "long",
      month: "long",
      day: "numeric",
    });
    if (range.from !== range.to) {
      const moment = (value: Date) =>
        value.toLocaleString(getLocale(), {
          weekday: "short",
          day: "numeric",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        });
      return `${moment(start)} – ${moment(end)}`;
    }
    const time = `${start.toLocaleTimeString(getLocale(), {
      hour: "2-digit",
      minute: "2-digit",
    })} – ${end.toLocaleTimeString(getLocale(), { hour: "2-digit", minute: "2-digit" })}`;
    return `${date} · ${time}`;
  };

  return (
    <Screen>
      <ScreenHeader title={t("event.shared")} showBack onBack={() => goBack()} />

      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          paddingHorizontal: spacing.lg,
          paddingBottom: spacing.lg,
        }}
      >
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : event ? (
          <Card>
            <AppText variant="headline">{event.activity_name || t("calendar.event")}</AppText>
            <AppText variant="callout" tone="secondary" style={{ marginTop: spacing.xs }}>
              {formatRange()}
            </AppText>
            {event.children?.name ? (
              <AppText variant="footnote" tone="primary" style={{ marginTop: spacing.sm }}>
                {event.children.name}
              </AppText>
            ) : null}
            {event.location ? (
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={t("contacts.openMap", { address: event.location })}
                onPress={() => openPlace(event.location!)}
                hitSlop={8}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  marginTop: spacing.md,
                }}
              >
                <Ionicons name="location-outline" size={16} color={colors.primary} />
                <AppText variant="footnote" tone="primary" style={{ flex: 1 }}>
                  {event.location}
                </AppText>
              </Pressable>
            ) : null}
            {event.notes ? (
              <LinkedText
                variant="footnote"
                tone="secondary"
                style={{ marginTop: spacing.sm }}
                text={event.notes}
              />
            ) : null}
            <View style={{ marginTop: spacing.md, gap: spacing.md }}>
              <GuestList event={guestEvent(event)} />
              <GuestLink event={guestEvent(event)} />
            </View>
            {event.child_id ? (
              <Button
                label={t("event.openCalendar")}
                variant="secondary"
                onPress={() =>
                  router.push({
                    pathname: "/child/calendar",
                    params: { childId: event.child_id ?? "" },
                  })
                }
                style={{ marginTop: spacing.xl }}
              />
            ) : null}
          </Card>
        ) : (
          <Card>
            <AppText variant="subhead">{t("event.unavailable")}</AppText>
            <AppText variant="body" tone="secondary" style={{ marginTop: spacing.xs }}>
              {t("event.unavailableBody")}
            </AppText>
            <Button
              label={t("common.goHome")}
              variant="secondary"
              onPress={() => router.replace("/(tabs)")}
              style={{ marginTop: spacing.lg }}
            />
          </Card>
        )}
      </ScrollView>
    </Screen>
  );
}
