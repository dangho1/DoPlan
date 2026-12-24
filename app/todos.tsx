import { OfflineBar } from "@/components/OfflineBar";
import { TodoRows } from "@/components/todos/TodoRows";
import { TodoSheet } from "@/components/todos/TodoSheet";
import { AppText, Card, EmptyState, IconButton, Screen, ScreenHeader } from "@/components/ui";
import { useChildren } from "@/hooks/queries/useChildren";
import { useTodos } from "@/hooks/queries/useTodos";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { useLanguage } from "@/lib/i18n";
import { groupTodos } from "@/lib/todos";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** The whole to-do list: now, later and lately done. */
export default function TodosScreen() {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const { data: user } = useCurrentUser();
  const { data: children = [] } = useChildren(user?.id);
  const { todos, unavailable, isPending, isError, isRefetching, refetch } = useTodos(user?.id);
  const [adding, setAdding] = useState({ key: 0, visible: false });
  const groups = groupTodos(todos, formatLocalDateKey(new Date()));
  const openForm = () => setAdding(({ key }) => ({ key: key + 1, visible: true }));

  return (
    <Screen onSwipeLeft={from === "left" ? () => router.dismissTo("/(tabs)") : undefined}>
      <ScreenHeader
        title={t("todo.title")}
        showBack
        backFallback="/(tabs)"
        hideBell
        right={
          <IconButton icon="add" label={t("todo.new")} onPress={openForm} />
        }
      />
      <OfflineBar />
      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: spacing.xl,
          paddingBottom: insets.bottom + spacing.xxl,
          gap: spacing.md,
          maxWidth: 760,
          width: "100%",
          alignSelf: "center",
        }}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={() => void refetch()} />}
      >
        {todos.length === 0 ? (
          unavailable ? (
            <EmptyState
              icon="construct-outline"
              title={t("todo.unavailable")}
              message={t("todo.unavailableBody")}
            />
          ) : isError ? (
            <EmptyState
              icon="alert-circle-outline"
              title={t("todo.loadError")}
              actionLabel={t("calendar.retry")}
              onAction={() => void refetch()}
            />
          ) : isPending ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <EmptyState
              icon="checkbox-outline"
              title={t("todo.empty")}
              message={t("todo.emptyBody")}
              actionLabel={t("todo.new")}
              onAction={openForm}
            />
          )
        ) : (
          (["now", "later", "done"] as const).map((group) =>
            groups[group].length > 0 ? (
              <Card key={group}>
                <AppText variant="subhead" style={{ marginBottom: spacing.xs }}>
                  {t(`todo.${group}`)}
                </AppText>
                <TodoRows todos={groups[group]} />
              </Card>
            ) : null,
          )
        )}
      </ScrollView>
      {adding.key > 0 ? (
        <TodoSheet
          key={adding.key}
          childOptions={children}
          visible={adding.visible}
          onClose={() => setAdding(({ key }) => ({ key, visible: false }))}
        />
      ) : null}
    </Screen>
  );
}
