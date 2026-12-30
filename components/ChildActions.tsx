import { ChildCalendarSheets } from "@/components/calendar/ChildCalendarSheets";
import { CopyFromChildSheet } from "@/components/CopyFromChildSheet";
import { useChildren } from "@/hooks/queries/useChildren";
import { useIsKid } from "@/hooks/queries/useKids";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import type { Child } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Pressable, View } from "react-native";
import { AppText, ChoiceRow } from "./ui";

/** Everything there is about one child, folded out under the child's name. */
export function ChildActions({ child, userId }: { child: Child; userId: string | undefined }) {
  const { colors, spacing } = useTheme();
  const { t } = useLanguage();
  const router = useRouter();
  // With an account of their own, a child sees the family but does not run it.
  const isKid = useIsKid(child.id);
  const { hasCustody, custodyOf } = useHousehold();
  const { data: children = [] } = useChildren(userId);
  const [copying, setCopying] = useState(false);
  /** Counts up, so the schedule opens afresh every time. */
  const [custody, setCustody] = useState<{ key: number; date: Date } | null>(null);

  const params = { childId: child.id, childName: child.name };

  return (
    <View style={{ gap: 6, paddingHorizontal: spacing.md, paddingBottom: spacing.md }}>
      <ChoiceRow
        choices={[
          {
            key: "calendar",
            icon: "calendar-outline",
            label: t("child.calendar"),
            onPress: () => router.push({ pathname: "/child/calendar", params }),
          },
          ...(isKid || !hasCustody || !custodyOf(child.id)
            ? []
            : [
                {
                  key: "custody",
                  icon: "swap-horizontal" as const,
                  label: t("child.custody"),
                  onPress: () =>
                    setCustody((opened) => ({ key: (opened?.key ?? 0) + 1, date: new Date() })),
                },
              ]),
          {
            key: "activities",
            icon: "repeat-outline",
            label: t("child.activities"),
            onPress: () => router.push({ pathname: "/child/activities", params }),
          },
        ]}
      />
      <ChoiceRow
        choices={[
          {
            key: "expenses",
            icon: "wallet-outline",
            label: t("child.expenses"),
            onPress: () => router.push({ pathname: "/child/economics", params }),
          },
          {
            key: "contacts",
            icon: "people-outline",
            label: t("child.contacts"),
            onPress: () => router.push({ pathname: "/child/contacts", params }),
          },
          ...(isKid
            ? []
            : [
                {
                  key: "settings",
                  icon: "settings-outline" as const,
                  label: t("child.settings"),
                  onPress: () => router.push({ pathname: "/child/child-settings", params }),
                },
              ]),
        ]}
      />

      {children.length > 1 && !isKid ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setCopying(true)}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: spacing.sm,
            minHeight: 40,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Ionicons name="copy-outline" size={16} color={colors.primary} />
          <AppText variant="footnote" weight="600" tone="primary">
            {t("copy.menu")}
          </AppText>
        </Pressable>
      ) : null}

      {custody ? (
        <ChildCalendarSheets
          key={custody.key}
          child={child}
          childOptions={children.length > 0 ? children : [child]}
          initialDate={custody.date}
          mode="custody"
        />
      ) : null}
      <CopyFromChildSheet
        visible={copying}
        onClose={() => setCopying(false)}
        userId={userId}
        target={{ id: child.id, name: child.name }}
      />
    </View>
  );
}
