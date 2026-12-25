import type { AddFormKind } from "@/components/calendar/ChildCalendarSheets";
import { useChildren } from "@/hooks/queries/useChildren";
import { useKidChildIds } from "@/hooks/queries/useKids";
import { useTheme } from "@/hooks/useTheme";
import { getChildCalendarColor } from "@/constants/ChildColors";
import { useLanguage } from "@/lib/i18n";
import type { Child } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { AppText, ChoiceRow, RowGroup, Sheet } from "./ui";

/** How long a Sheet takes to slide away; iOS drops what is opened before that. */
const SHEET_DISMISS_MS = 600;

/** What people come for most often, so that nobody has to know where it is. */
export function QuickActions({
  userId,
  onAdd,
}: {
  userId: string | undefined;
  onAdd: (form: AddFormKind) => void;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const router = useRouter();
  const { data: children = [] } = useChildren(userId);
  const kidOf = useKidChildIds();
  const [choosing, setChoosing] = useState(false);
  // A child's own account neither changes the schedule nor adds costs.
  const own = children.filter((child) => !kidOf.includes(child.id));

  const addExpense = (child: Child) =>
    router.push({
      pathname: "/child/economics",
      // A new value each time: the page may still be there from the last one.
      params: { childId: child.id, childName: child.name, add: String(Date.now()) },
    });

  return (
    <View style={{ marginBottom: spacing.md }}>
      <ChoiceRow
        choices={[
          ...(own.length > 0
            ? [
                {
                  key: "swap",
                  icon: "swap-horizontal" as const,
                  label: t("home.swapDay"),
                  onPress: () => onAdd("responsibility"),
                },
              ]
            : []),
          {
            key: "event",
            icon: "calendar-outline",
            label: t("home.newEvent"),
            onPress: () => onAdd("event"),
          },
          ...(own.length > 0
            ? [
                {
                  key: "expense",
                  icon: "wallet-outline" as const,
                  label: t("home.shareCost"),
                  onPress: () => (own.length === 1 ? addExpense(own[0]) : setChoosing(true)),
                },
              ]
            : []),
        ]}
      />
      <Sheet visible={choosing} onClose={() => setChoosing(false)} title={t("calendar.chooseChild")}>
        <RowGroup>
          {own.map((child) => (
            <Pressable
              key={child.id}
              accessibilityRole="button"
              onPress={() => {
                setChoosing(false);
                setTimeout(() => addExpense(child), SHEET_DISMISS_MS);
              }}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                minHeight: 52,
                paddingHorizontal: spacing.md,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <View
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 5,
                  backgroundColor: getChildCalendarColor(child.id, child.color),
                }}
              />
              <AppText variant="callout" style={{ flex: 1 }}>
                {child.name.trim()}
              </AppText>
              <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
            </Pressable>
          ))}
        </RowGroup>
      </Sheet>
    </View>
  );
}
