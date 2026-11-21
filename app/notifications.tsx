import { Ionicons } from "@expo/vector-icons";
import * as Notifications from "expo-notifications";
import { useRouter } from "expo-router";
import React, { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Linking,
  Pressable,
  ScrollView,
  Switch,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Button,
  Card,
  Screen,
  ScreenHeader,
  Section,
} from "@/components/ui";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from "@/hooks/queries/useNotificationPreferences";
import { useTheme } from "@/hooks/useTheme";
import { cancelAllEventAlerts } from "@/lib/eventNotifications";
import {
  registerPushNotifications,
  unregisterPushNotifications,
} from "@/lib/pushNotifications";

/**
 * Notification settings (DOP-120): explains why the app asks for permission,
 * separates household push from local event reminders, and points at the system
 * settings when the OS has already denied permission.
 */
export default function NotificationSettingsScreen() {
  const router = useRouter();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.id;

  const { data: preferences } = useNotificationPreferences(userId);
  const updatePreferences = useUpdateNotificationPreferences(userId);

  const [permission, setPermission] = useState<
    "granted" | "denied" | "undetermined"
  >("undetermined");

  const refreshPermission = useCallback(async () => {
    const current = await Notifications.getPermissionsAsync();
    setPermission(
      current.granted
        ? "granted"
        : current.canAskAgain
          ? "undetermined"
          : "denied",
    );
  }, []);

  useEffect(() => {
    refreshPermission();
  }, [refreshPermission]);

  const handlePushToggle = async (enabled: boolean) => {
    if (!userId) return;

    if (!enabled) {
      await unregisterPushNotifications(userId);
      updatePreferences.mutate({ push_enabled: false });
      return;
    }

    const current = await Notifications.getPermissionsAsync();
    const granted =
      current.granted ||
      (await Notifications.requestPermissionsAsync()).granted;

    if (!granted) {
      await refreshPermission();
      Alert.alert(
        "Notifications are blocked",
        "Allow notifications for DoPlan in the system settings, then come back here.",
        [
          { text: "Not now", style: "cancel" },
          { text: "Open settings", onPress: () => Linking.openSettings() },
        ],
      );
      return;
    }

    updatePreferences.mutate({ push_enabled: true });
    await registerPushNotifications(userId);
  };

  const handleEventAlertsToggle = async (enabled: boolean) => {
    if (!userId) return;

    updatePreferences.mutate({ event_alerts_enabled: enabled });
    if (!enabled) {
      await cancelAllEventAlerts();
    }
  };

  const rowStyle = {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: spacing.md,
    paddingVertical: spacing.md,
  };

  return (
    <Screen>
      <ScreenHeader
        title="Notifications"
        subtitle="Choose what reaches you."
        showBack
        onBack={() => router.back()}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.xl,
          paddingBottom: insets.bottom + spacing.xxl,
          maxWidth: 760,
          width: "100%",
          alignSelf: "center",
        }}
        showsVerticalScrollIndicator={false}
      >
        <Card style={{ marginBottom: spacing.lg }}>
          <View style={rowStyle}>
            <View style={{ flex: 1 }}>
              <AppText variant="callout" weight="600">
                Push notifications
              </AppText>
              <AppText variant="caption" tone="secondary">
                Messages, co-parent invites, custody changes and new expenses.
              </AppText>
            </View>
            <Switch
              accessibilityLabel="Push notifications"
              value={preferences?.push_enabled ?? true}
              onValueChange={handlePushToggle}
              trackColor={{ true: colors.primary, false: colors.lineStrong }}
            />
          </View>

          <View style={{ height: 1, backgroundColor: colors.line }} />

          <View style={rowStyle}>
            <View style={{ flex: 1 }}>
              <AppText variant="callout" weight="600">
                Event reminders
              </AppText>
              <AppText variant="caption" tone="secondary">
                Alerts before a calendar event or a weekly activity.
              </AppText>
            </View>
            <Switch
              accessibilityLabel="Event reminders"
              value={preferences?.event_alerts_enabled ?? true}
              onValueChange={handleEventAlertsToggle}
              trackColor={{ true: colors.primary, false: colors.lineStrong }}
            />
          </View>
        </Card>

        <Section
          title="System permission"
          description={
            permission === "granted"
              ? "DoPlan is allowed to send notifications on this device."
              : "Notifications are off at the system level, so nothing can reach you until this is enabled."
          }
        >
          <View style={rowStyle}>
            <Ionicons
              name={
                permission === "granted"
                  ? "checkmark-circle"
                  : "alert-circle-outline"
              }
              size={20}
              color={
                permission === "granted" ? colors.success : colors.warning
              }
            />
            <AppText variant="callout" style={{ flex: 1 }}>
              {permission === "granted"
                ? "Allowed"
                : permission === "denied"
                  ? "Blocked in system settings"
                  : "Not asked yet"}
            </AppText>
          </View>
          {permission !== "granted" ? (
            <Button
              label="Open system settings"
              variant="secondary"
              icon="settings-outline"
              onPress={() => Linking.openSettings()}
            />
          ) : null}
        </Section>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Refresh permission status"
          onPress={refreshPermission}
          style={{ alignSelf: "center", paddingVertical: spacing.lg }}
        >
          <AppText variant="footnote" tone="muted">
            Refresh status
          </AppText>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}
