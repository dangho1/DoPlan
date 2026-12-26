import { AppText, Button, Card, EmptyState, Screen, ScreenHeader } from "@/components/ui";
import { useOutbox } from "@/hooks/queries/useOutbox";
import { useTheme } from "@/hooks/useTheme";
import { getLocale, useLanguage, type TranslationKey } from "@/lib/i18n";
import type { OutboxItem, OutboxTable } from "@/lib/outbox";
import { removeWaitingItem, retryWaitingItem } from "@/lib/outboxStore";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Alert, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const KINDS: Record<OutboxTable, { icon: keyof typeof Ionicons.glyphMap; name: TranslationKey }> = {
  calendar_events: { icon: "calendar-outline", name: "inbox.kind.event" },
  recurring_activities: { icon: "repeat-outline", name: "inbox.kind.activity" },
  messages: { icon: "chatbubble-outline", name: "offline.kindMessage" },
  expenses: { icon: "wallet-outline", name: "offline.kindExpense" },
  contacts: { icon: "people-outline", name: "offline.kindContact" },
  custody_override_requests: { icon: "swap-horizontal", name: "inbox.kind.custody_day" },
  todos: { icon: "checkbox-outline", name: "todo.title" },
};

/** Everything added without internet that nobody else can see yet. */
export default function OutboxScreen() {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const items = useOutbox().filter((item) => !item.sent);

  const remove = (item: OutboxItem) =>
    Alert.alert(t("offline.removeTitle"), item.label, [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.remove"),
        style: "destructive",
        onPress: () => void removeWaitingItem(item.id),
      },
    ]);

  return (
    <Screen>
      <ScreenHeader title={t("offline.title")} showBack backFallback="/(tabs)" hideBell />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.page,
          paddingBottom: insets.bottom + spacing.xxl,
          gap: spacing.md,
          maxWidth: 760,
          width: "100%",
          alignSelf: "center",
        }}
        showsVerticalScrollIndicator={false}
      >
        {items.length === 0 ? (
          <EmptyState icon="checkmark-circle-outline" title={t("offline.empty")} />
        ) : (
          <AppText variant="footnote" tone="secondary" style={{ paddingHorizontal: spacing.sm }}>
            {t("offline.hint")}
          </AppText>
        )}
        {items.map((item) => (
          <Card key={item.id}>
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Ionicons name={KINDS[item.table].icon} size={22} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <AppText variant="caption" tone="secondary">
                  {t(KINDS[item.table].name)}
                </AppText>
                <AppText variant="callout" weight="600" numberOfLines={3}>
                  {item.label}
                </AppText>
                <AppText variant="caption" tone={item.failed ? "danger" : "secondary"}>
                  {item.failed
                    ? t("offline.failed")
                    : t("offline.savedAt", {
                        time: new Date(item.createdAt).toLocaleString(getLocale(), {
                          dateStyle: "medium",
                          timeStyle: "short",
                        }),
                      })}
                </AppText>
              </View>
            </View>
            <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
              <Button
                label={t("common.remove")}
                variant="secondary"
                size="sm"
                style={{ flex: 1 }}
                onPress={() => remove(item)}
              />
              {item.failed ? (
                <Button
                  label={t("offline.retry")}
                  size="sm"
                  style={{ flex: 1 }}
                  onPress={() => void retryWaitingItem(item.id)}
                />
              ) : null}
            </View>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}
