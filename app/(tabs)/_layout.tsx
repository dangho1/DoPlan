import { TabBarIcon } from "@/components/navigation/TabBarIcon";
import { useCalendarInbox } from "@/hooks/queries/useCalendarInbox";
import { useChildren } from "@/hooks/queries/useChildren";
import { usePhoneCalendarRefresh } from "@/hooks/queries/usePhoneCalendar";
import { useConversations } from "@/hooks/queries/useConversations";
import { useOutboxSync } from "@/hooks/queries/useOutbox";
import { usePrepareOffline } from "@/hooks/usePrepareOffline";
import { useActivityReminders } from "@/hooks/useActivityReminders";
import { useCalendarRealtime } from "@/hooks/useCalendarRealtime";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { TrialNotice } from "@/components/TrialNotice";
import { WeekNotice } from "@/components/WeekNotice";
import { usePackingReminders } from "@/hooks/usePackingReminders";
import { useSwishReturn } from "@/hooks/useSwishReturn";
import { useSharedListUpdates } from "@/hooks/queries/useSharedLists";
import { useTodoReminders } from "@/hooks/useTodoReminders";
import { useTheme } from "@/hooks/useTheme";
import { useLanguage } from "@/lib/i18n";
import { CommonActions, type NavigationProp, type ParamListBase } from "@react-navigation/native";
import { Tabs } from "expo-router";
import React from "react";

/**
 * Starts the pages about a child afresh once they are left. Otherwise the next
 * one opens on top of the last one, and Back leads to that.
 */
function forgetChildPages(navigation: NavigationProp<ParamListBase>) {
  const state = navigation.getState();
  const old = state?.routes.find(({ name }) => name === "child");
  // Something else on top of the tabs, such as the inbox, is not leaving them.
  if (!old || state.routes[state.index].key === old.key) return;
  const history = state.history as { key?: string }[] | undefined;
  navigation.dispatch({
    ...CommonActions.reset({
      ...state,
      // Without a key it gets a new one, and so a new empty stack.
      routes: state.routes.map((route) => (route === old ? { name: old.name } : route)),
      history: history?.filter(({ key }) => key !== old.key),
    } as Parameters<typeof CommonActions.reset>[0]),
    target: state.key,
  });
}

export default function TabLayout() {
  useCalendarRealtime();
  usePhoneCalendarRefresh();
  const { colors } = useTheme();
  const { t } = useLanguage();
  const { data: user } = useCurrentUser();
  useOutboxSync(user?.id);
  usePrepareOffline(user?.id);
  useTodoReminders(user?.id);
  useSharedListUpdates(user?.id);
  usePackingReminders(user?.id);
  useActivityReminders(user?.id);
  useSwishReturn(user?.id);
  const { data: children = [] } = useChildren(user?.id);
  const { data: conversations = [] } = useConversations(user?.id);
  const unread = conversations.reduce((sum, chat) => sum + (chat.unread_count ?? 0), 0);
  const { toAnswer } = useCalendarInbox(
    children.map((child) => child.id),
    user?.id,
  );

  return (
    <>
    <WeekNotice userId={user?.id} />
    <TrialNotice userId={user?.id} />
    <Tabs
      // Back from a child's page leads to where it was opened, not always Home.
      backBehavior="history"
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
      <Tabs.Screen
        name="child"
        options={{ href: null }}
        listeners={({ navigation }) => ({ blur: () => forgetChildPages(navigation) })}
      />
      <Tabs.Screen name="settings" options={{ href: null }} />
    </Tabs>
    </>
  );
}
