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
import { CalmNotices } from "@/components/CalmNotices";
import { WeekNoticeSetting } from "@/components/WeekNoticeSetting";
import {
  AppText,
  Button,
  Card,
  Screen,
  ScreenHeader,
  Section,
  Segmented,
} from "@/components/ui";
import { isNotInstalled } from "@/hooks/queries/useExpenses";
import {
  canRequireApproval,
  CHANGE_KINDS,
  getLevel,
  getLevelPatch,
  type ChangeKind,
  type ChangeLevel,
} from "@/lib/changeLevels";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import {
  useNotificationPreferences,
  useUpdateNotificationPreferences,
} from "@/hooks/queries/useNotificationPreferences";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { useIsKid } from "@/hooks/queries/useKids";
import { useTheme } from "@/hooks/useTheme";
import { alertNotSaved } from "@/lib/alertNotSaved";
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
  >("granted");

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

  /** What the phone does follows only what was saved. */
  const saveToggle = (patch: Parameters<typeof updatePreferences.mutateAsync>[0]) =>
    updatePreferences.mutateAsync(patch).then(
      () => true,
      (error: unknown) => {
        alertNotSaved(error);
        return false;
      },
    );

  const handlePushToggle = async (enabled: boolean) => {
    if (!userId) return;

    if (!enabled) {
      if (await saveToggle({ push_enabled: false })) await unregisterPushNotifications(userId);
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

    if (await saveToggle({ push_enabled: true })) await registerPushNotifications(userId);
  };

  const handleEventAlertsToggle = async (enabled: boolean) => {
    if (!userId) return;

    if ((await saveToggle({ event_alerts_enabled: enabled })) && !enabled) {
      await cancelAllEventAlerts();
    }
  };

  const chooseLevel = (kind: ChangeKind, level: ChangeLevel) => {
    const patch = getLevelPatch(preferences, kind, level);
    if (!userId || Object.keys(patch).length === 0) return;
    updatePreferences.mutate(patch, {
      onError: (error) =>
        Alert.alert(
          t("common.saveFailed"),
          t(isNotInstalled(error) ? "changes.notReady" : "common.tryAgain"),
        ),
    });
  };

  // A child approves nothing, and is not told what the guardians decide.
  const isKid = useIsKid();
  // Custody is changed by somebody who shares a child with you, and nobody else.
  const { data: children = [] } = useChildren(userId);
  const { data: guardians = {} } = useChildGuardians(children.map(({ id }) => id));
  const sharesChild = Object.values(guardians).some((people) =>
    people.some((person) => !person.isKid && person.userId !== userId),
  );
  const kinds = CHANGE_KINDS.filter(
    (kind) => sharesChild || (kind !== "custody_schedule" && kind !== "custody_day"),
  );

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
          paddingHorizontal: spacing.page,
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

          <CalmNotices />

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

          <WeekNoticeSetting />
        </Card>

        {isKid ? null : (
          <Section title={t("changes.settings")} description={t("changes.settingsHint")}>
            <Card>
              {kinds.map((kind) => (
                <View key={kind} style={{ paddingVertical: spacing.sm }}>
                  <AppText variant="callout" weight="600" style={{ marginBottom: 6 }}>
                    {t(`changes.kind.${kind}`)}
                  </AppText>
                  <Segmented
                    compact
                    value={getLevel(preferences, kind)}
                    onChange={(level) => chooseLevel(kind, level)}
                    options={(["approve", "notify", "list"] as const)
                      .filter((level) => level !== "approve" || canRequireApproval(kind))
                      .map((level) => ({ value: level, label: t(`changes.level.${level}`) }))}
                  />
                </View>
              ))}
            </Card>
            <AppText variant="footnote" tone="secondary" style={{ padding: spacing.sm }}>
              {t("changes.settingsFootnote")}
            </AppText>
          </Section>
        )}

        {permission !== "granted" ? (
          <>
            <Section
              title={t("notifications.permission")}
              description={t("notifications.blocked")}
            >
              <View style={rowStyle}>
                <Ionicons name="alert-circle-outline" size={20} color={colors.warning} />
                <AppText variant="callout" style={{ flex: 1 }}>
                  {t(permission === "denied" ? "notifications.denied" : "notifications.notAsked")}
                </AppText>
              </View>
              <Button
                label={t("notifications.openSettings")}
                variant="secondary"
                icon="settings-outline"
                onPress={() => Linking.openSettings()}
              />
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
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
