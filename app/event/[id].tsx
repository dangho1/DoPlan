import { Ionicons } from "@expo/vector-icons";
import { getLocale } from "@/lib/i18n";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import {
  AppText,
  Button,
  Card,
  Screen,
  ScreenHeader,
} from "@/components/ui";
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

  const formatRange = () => {
    if (!event) return "";
    const start = new Date(event.start_time);
    const end = new Date(event.end_time);
    const date = start.toLocaleDateString(getLocale(), {
      weekday: "long",
      month: "long",
      day: "numeric",
    });
    const time = `${start.toLocaleTimeString(undefined, {
      hour: "2-digit",
      minute: "2-digit",
    })} – ${end.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}`;
    return `${date} · ${time}`;
  };

  return (
    <Screen>
      <ScreenHeader title="Shared event" showBack onBack={() => router.back()} />

      <View style={{ flex: 1, justifyContent: "center", paddingHorizontal: spacing.xl }}>
        {loading ? (
          <ActivityIndicator color={colors.primary} />
        ) : event ? (
          <Card>
            <AppText variant="headline">{event.activity_name || "Event"}</AppText>
            <AppText variant="callout" tone="secondary" style={{ marginTop: spacing.xs }}>
              {formatRange()}
            </AppText>
            {event.children?.name ? (
              <AppText variant="footnote" tone="primary" style={{ marginTop: spacing.sm }}>
                {event.children.name}
              </AppText>
            ) : null}
            {event.location ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  marginTop: spacing.md,
                }}
              >
                <Ionicons name="location-outline" size={16} color={colors.inkSecondary} />
                <AppText variant="footnote" tone="secondary">
                  {event.location}
                </AppText>
              </View>
            ) : null}
            {event.notes ? (
              <AppText variant="footnote" tone="secondary" style={{ marginTop: spacing.sm }}>
                {event.notes}
              </AppText>
            ) : null}
            {event.child_id ? (
              <Button
                label="Open the calendar"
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
            <AppText variant="subhead">This event isn&apos;t available</AppText>
            <AppText variant="body" tone="secondary" style={{ marginTop: spacing.xs }}>
              It may have been deleted, or your account doesn&apos;t share that
              child&apos;s calendar.
            </AppText>
            <Button
              label="Go home"
              variant="secondary"
              onPress={() => router.replace("/(tabs)")}
              style={{ marginTop: spacing.lg }}
            />
          </Card>
        )}
      </View>
    </Screen>
  );
}
