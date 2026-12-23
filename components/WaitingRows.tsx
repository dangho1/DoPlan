import { askAboutWaitingRow, useWaitingRows } from "@/hooks/queries/useOutbox";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import type { OutboxTable } from "@/lib/outbox";
import { Ionicons } from "@expo/vector-icons";
import React from "react";
import { Pressable, View } from "react-native";
import { AppText } from "./ui";

/** What was added to a child's list without internet, above the list itself. */
export function WaitingRows({
  table,
  childId,
  loaded,
}: {
  table: OutboxTable;
  childId: string | undefined;
  loaded: readonly { id: string }[];
}) {
  const { t } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const rows = useWaitingRows(table).filter(
    ({ row }) => row.child_id === childId && !loaded.some(({ id }) => id === row.id),
  );

  return rows.map(({ row, item }) => (
    <Pressable
      key={row.id}
      accessibilityRole="button"
      disabled={item.sent}
      onPress={() => askAboutWaitingRow(row.id, item.label)}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        padding: spacing.lg,
        marginBottom: spacing.sm,
        borderRadius: radius.lg,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: colors.lineStrong,
      }}
    >
      <Ionicons name="time-outline" size={20} color={colors.inkSecondary} />
      <View style={{ flex: 1 }}>
        <AppText variant="callout" weight="600">
          {item.label}
        </AppText>
        <AppText variant="caption" tone="secondary">
          {t(item.failed ? "offline.failed" : "offline.waiting")}
        </AppText>
      </View>
    </Pressable>
  ));
}
