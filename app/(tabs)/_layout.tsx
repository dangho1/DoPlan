import { TabBarIcon } from "@/components/navigation/TabBarIcon";
import { useCalendarInbox } from "@/hooks/queries/useCalendarInbox";
import { useChildren } from "@/hooks/queries/useChildren";
import { usePhoneCalendarRefresh } from "@/hooks/queries/usePhoneCalendar";
import { useConversations } from "@/hooks/queries/useConversations";
import { useOutboxSync } from "@/hooks/queries/useOutbox";
import { usePrepareOffline } from "@/hooks/usePrepareOffline";
import { useCalendarRealtime } from "@/hooks/useCalendarRealtime";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { usePackingReminders } from "@/hooks/usePackingReminders";
import { useSwishQuestion } from "@/hooks/useSwishQuestion";
import { useTodoReminders } from "@/hooks/useTodoReminders";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { Tabs } from "expo-router";
import React from "react";

export default function TabLayout() {
  useCalendarRealtime();
  usePhoneCalendarRefresh();
  const { colors } = useTheme();
  const { t } = useLanguage();
  const { data: user } = useCurrentUser();
  useOutboxSync(user?.id);
  usePrepareOffline(user?.id);
  useTodoReminders(user?.id);
  usePackingReminders(user?.id);
  useSwishQuestion(user?.id);
  const { data: children = [] } = useChildren(user?.id);
  const { data: conversations = [] } = useConversations(user?.id);
  const unread = conversations.reduce((sum, chat) => sum + (chat.unread_count ?? 0), 0);
  const { toAnswer } = useCalendarInbox(
    children.map((child) => child.id),
    user?.id,
  );

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.inkTertiary,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.line,
          borderTopWidth: 1,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: "600",
          marginTop: 2,
        },
        tabBarItemStyle: {
          paddingTop: 4,
        },
        sceneStyle: {
          backgroundColor: colors.canvas,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("tab.home"),
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon name={focused ? "home" : "home-outline"} color={color} size={24} />
          ),
        }}
      />
      <Tabs.Screen
        name="combined-calendar"
        options={{
          title: t("tab.calendar"),
          tabBarBadge: toAnswer > 0 ? toAnswer : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.danger, color: "#FFFFFF" },
          tabBarAccessibilityLabel:
            toAnswer > 0
              ? `${t("tab.calendar")}, ${t(
                  toAnswer === 1 ? "calendar.oneToAnswer" : "calendar.manyToAnswer",
                  { count: String(toAnswer) },
                )}`
              : undefined,
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon name={focused ? "calendar" : "calendar-outline"} color={color} size={24} />
          ),
        }}
      />
      <Tabs.Screen
        name="friends"
        options={{
          title: t("tab.messages"),
          tabBarBadge: unread > 0 ? (unread > 99 ? "99+" : unread) : undefined,
          tabBarBadgeStyle: { backgroundColor: colors.danger, color: "#FFFFFF" },
          tabBarAccessibilityLabel:
            unread > 0
              ? `${t("tab.messages")}, ${t("messages.unread", { count: String(unread) })}`
              : undefined,
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon
              name={focused ? "chatbubble" : "chatbubble-outline"}
              color={color}
              size={24}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: t("tab.profile"),
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon name={focused ? "person" : "person-outline"} color={color} size={24} />
          ),
        }}
      />
      <Tabs.Screen name="child" options={{ href: null }} />
      <Tabs.Screen name="settings" options={{ href: null }} />
    </Tabs>
  );
}
