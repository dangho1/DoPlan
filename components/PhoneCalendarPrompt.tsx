import {
  usePhoneCalendarSettings,
  useSavePhoneCalendarSettings,
} from "@/hooks/queries/usePhoneCalendar";
import { useAskForPhoneCalendar } from "@/hooks/useAskForPhoneCalendar";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React from "react";
import { View } from "react-native";
import { AppText, Button, Card, showToast } from "./ui";

/** Asks once, on Home, whether to show the phone's own calendar. */
export function PhoneCalendarPrompt({ userId }: { userId: string | undefined }) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const { data: settings } = usePhoneCalendarSettings(userId);
  const save = useSavePhoneCalendarSettings(userId);
  const { ask, isPending } = useAskForPhoneCalendar(userId);

  if (!settings || settings.asked || settings.enabled) return null;

  return (
    <Card style={{ marginBottom: spacing.xl }}>
      <View style={{ flexDirection: "row", gap: spacing.md }}>
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            backgroundColor: colors.primarySoft,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Ionicons name="phone-portrait-outline" size={22} color={colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <AppText variant="callout" weight="600">
            {t("phoneCalendar.ask")}
          </AppText>
          <AppText variant="footnote" tone="secondary" style={{ marginTop: 2 }}>
            {t("phoneCalendar.private")}
          </AppText>
        </View>
      </View>
      <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
        <Button
          label={t("chat.notNow")}
          variant="secondary"
          size="sm"
          style={{ flex: 1 }}
          disabled={isPending}
          onPress={() => {
            save.mutate({ asked: true });
            showToast(t("phoneCalendar.later"));
          }}
        />
        <Button
          label={t("phoneCalendar.yes")}
          size="sm"
          style={{ flex: 1 }}
          loading={isPending}
          onPress={() => ask(() => router.push("/phone-calendar"))}
        />
      </View>
    </Card>
  );
}
