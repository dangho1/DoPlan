import { useAnswerSchedule, useScheduleTalks } from "@/hooks/queries/useScheduleTalks";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { Ionicons } from "@expo/vector-icons";
import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { ScheduleAnswerSheet } from "./ScheduleAnswerSheet";
import { AppText, Button, Card } from "./ui";

/**
 * On Home until two parents have agreed on their first schedule: what the other
 * one suggests, to say yes to or to answer with something else.
 */
export function ScheduleTalks({ userId }: { userId: string | undefined }) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const offline = useIsOffline();
  const talks = useScheduleTalks(userId).filter((talk) => talk.isFirst);
  const { mutate: answer } = useAnswerSchedule(userId);
  const [open, setOpen] = useState(false);

  // A yes to exactly what I filled in myself is nothing to ask me about.
  const agreed = talks.find((talk) => talk.isAgreed);
  const settled = useRef<string[]>([]);
  useEffect(() => {
    if (!agreed || offline || settled.current.includes(agreed.key)) return;
    settled.current.push(agreed.key);
    answer({ talk: agreed, answer: "yes" });
  }, [agreed, answer, offline]);

  const talk = talks.find((item) => !item.isAgreed);
  if (!talk) return null;
  const name = talk.other.name || t("child.guardian");

  return (
    <Card style={{ marginBottom: spacing.xl }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <Ionicons name="calendar-outline" size={24} color={colors.primary} />
        <View style={{ flex: 1 }}>
          <AppText variant="callout" weight="600">
            {t("talk.title", { name })}
          </AppText>
          <AppText variant="caption" tone="secondary">
            {t("talk.body", { children: talk.children.map((child) => child.name).join(", ") })}
          </AppText>
        </View>
      </View>
      <Button
        label={t("talk.look")}
        size="sm"
        style={{ marginTop: spacing.md }}
        onPress={() => setOpen(true)}
      />
      <ScheduleAnswerSheet
        key={talk.key}
        userId={userId}
        talk={talk}
        visible={open}
        onClose={() => setOpen(false)}
      />
    </Card>
  );
}
