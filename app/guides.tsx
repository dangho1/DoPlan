import { TipRows, type PageWithTip } from "@/components/PageTip";
import { WelcomeGuide } from "@/components/WelcomeGuide";
import { AppText, RowGroup, Screen, ScreenHeader } from "@/components/ui";
import { useChildren } from "@/hooks/queries/useChildren";
import { useIsKid } from "@/hooks/queries/useKids";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useHousehold } from "@/hooks/useHousehold";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { Ionicons } from "@expo/vector-icons";
import React, { useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** Every guide that has been put away, to look at again. */
export default function GuidesScreen() {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { data: user } = useCurrentUser();
  const { data: children = [] } = useChildren(user?.id);
  const isKid = useIsKid();
  const { hasCustody } = useHousehold();
  const [open, setOpen] = useState<PageWithTip | null>(null);
  const [firstOpen, setFirstOpen] = useState(false);

  const hasChildren = children.length > 0;
  // Named and marked like the pages themselves, in the order they are met.
  const pages: {
    tip: PageWithTip;
    title: string;
    icon: keyof typeof Ionicons.glyphMap;
    hidden?: boolean;
  }[] = [
    { tip: "home", title: t("tab.home"), icon: "home-outline" },
    { tip: "calendar", title: t("tab.calendar"), icon: "calendar-outline" },
    {
      tip: "custody",
      title: t("child.custody"),
      icon: "people-outline",
      hidden: !hasChildren || !hasCustody || isKid,
    },
    {
      tip: "handover",
      title: t("handover.title"),
      icon: "swap-horizontal",
      hidden: !hasChildren || !hasCustody || isKid,
    },
    { tip: "messages", title: t("tab.messages"), icon: "chatbubbles-outline" },
    { tip: "chat", title: t("chat.title"), icon: "chatbubble-outline" },
    { tip: "todos", title: t("todo.title"), icon: "checkbox-outline" },
    { tip: "inbox", title: t("inbox.title"), icon: "notifications-outline" },
    { tip: "calm", title: t("calm.title"), icon: "moon-outline" },
    { tip: "profile", title: t("tab.profile"), icon: "person-outline", hidden: !hasChildren },
    { tip: "expenses", title: t("expenses.title"), icon: "wallet-outline", hidden: !hasChildren },
    {
      tip: "familyExpenses",
      title: `${t("expenses.title")} · ${t("expenses.family")}`,
      icon: "wallet-outline",
      hidden: !hasChildren,
    },
  ];

  const rowStyle = {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  } as const;

  return (
    <Screen>
      <ScreenHeader
        title={t("guide.title")}
        showBack
        backFallback="/(tabs)/settings"
        hideBell
      />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.page,
          paddingBottom: insets.bottom + spacing.xxl,
          gap: spacing.sm,
          maxWidth: 760,
          width: "100%",
          alignSelf: "center",
        }}
        showsVerticalScrollIndicator={false}
      >
        <RowGroup>
          <Pressable
            accessibilityRole="button"
            onPress={() => setFirstOpen(true)}
            style={({ pressed }) => [rowStyle, { opacity: pressed ? 0.6 : 1 }]}
          >
            <Ionicons name="help-circle-outline" size={20} color={colors.primary} />
            <AppText variant="callout" style={{ flex: 1 }}>
              {t("guide.first")}
            </AppText>
            <Ionicons name="chevron-forward" size={18} color={colors.inkTertiary} />
          </Pressable>
        </RowGroup>

        <AppText
          variant="label"
          tone="secondary"
          accessibilityRole="header"
          style={{ marginTop: spacing.sm }}
        >
          {t("guide.pages")}
        </AppText>
        <RowGroup>
          {pages
            .filter(({ hidden }) => !hidden)
            .map(({ tip, title, icon }) => (
              <View key={tip}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: open === tip }}
                  onPress={() => setOpen(open === tip ? null : tip)}
                  style={({ pressed }) => [rowStyle, { opacity: pressed ? 0.6 : 1 }]}
                >
                  <Ionicons name={icon} size={20} color={colors.primary} />
                  <AppText
                    variant="callout"
                    weight={open === tip ? "600" : undefined}
                    style={{ flex: 1 }}
                  >
                    {title}
                  </AppText>
                  <Ionicons
                    name={open === tip ? "chevron-up" : "chevron-down"}
                    size={18}
                    color={colors.inkTertiary}
                  />
                </Pressable>
                {open === tip ? (
                  <View
                    style={{
                      gap: spacing.sm,
                      paddingHorizontal: spacing.lg,
                      paddingBottom: spacing.lg,
                    }}
                  >
                    <TipRows tip={tip} />
                  </View>
                ) : null}
              </View>
            ))}
        </RowGroup>
      </ScrollView>

      <Modal visible={firstOpen} animationType="slide" onRequestClose={() => setFirstOpen(false)}>
        <WelcomeGuide again onDone={() => setFirstOpen(false)} />
      </Modal>
    </Screen>
  );
}
