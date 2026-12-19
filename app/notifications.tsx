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
import { useLanguage } from "@/lib/i18n";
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
  const { t } = useLanguage();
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
        t("notifications.blockedTitle"),
        t("notifications.blockedBody"),
        [
          { text: t("chat.notNow"), style: "cancel" },
          { text: t("chat.openSettings"), onPress: () => Linking.openSettings() },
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
        title={t("notifications.title")}
        subtitle={t("notifications.subtitle")}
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
                {t("notifications.push")}
              </AppText>
              <AppText variant="caption" tone="secondary">
                {t("notifications.pushDescription")}
              </AppText>
            </View>
            <Switch
              accessibilityLabel={t("notifications.pushLabel")}
              value={preferences?.push_enabled ?? true}
              onValueChange={handlePushToggle}
              trackColor={{ true: colors.primary, false: colors.lineStrong }}
            />
          </View>

          <View style={{ height: 1, backgroundColor: colors.line }} />

          <View style={rowStyle}>
            <View style={{ flex: 1 }}>
              <AppText variant="callout" weight="600">
                {t("notifications.reminders")}
              </AppText>
              <AppText variant="caption" tone="secondary">
                {t("notifications.remindersDescription")}
              </AppText>
            </View>
            <Switch
              accessibilityLabel={t("notifications.remindersLabel")}
              value={preferences?.event_alerts_enabled ?? true}
              onValueChange={handleEventAlertsToggle}
              trackColor={{ true: colors.primary, false: colors.lineStrong }}
            />
          </View>

          <View style={{ height: 1, backgroundColor: colors.line }} />

          <View style={rowStyle}>
            <View style={{ flex: 1 }}>
              <AppText variant="callout" weight="600">
                {t("notifications.approval")}
              </AppText>
              <AppText variant="caption" tone="secondary">
                {t("notifications.approvalDescription")}
              </AppText>
            </View>
            <Switch
              accessibilityLabel={t("notifications.approval")}
              disabled={updatePreferences.isPending || !userId}
              value={preferences?.activities_require_approval ?? true}
              onValueChange={(value) =>
                updatePreferences.mutate({ activities_require_approval: value }, {
                  onError: () => Alert.alert(t("common.tryAgain")),
                })
              }
              trackColor={{ true: colors.primary, false: colors.lineStrong }}
            />
          </View>
        </Card>

        <Section
          title={t("notifications.permission")}
          description={
            permission === "granted"
              ? t("notifications.allowed")
              : t("notifications.blocked")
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
                ? t("notifications.allowed")
                : permission === "denied"
                  ? t("notifications.denied")
                  : t("notifications.notAsked")}
            </AppText>
          </View>
          {permission !== "granted" ? (
            <Button
              label={t("notifications.openSettings")}
              variant="secondary"
              icon="settings-outline"
              onPress={() => Linking.openSettings()}
            />
          ) : null}
        </Section>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("notifications.refreshPermission")}
          onPress={refreshPermission}
          style={{ alignSelf: "center", paddingVertical: spacing.lg }}
        >
          <AppText variant="footnote" tone="muted">
            {t("notifications.refresh")}
          </AppText>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}
