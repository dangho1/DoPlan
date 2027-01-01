import { PageTip } from "@/components/PageTip";
import { OfflineBar } from "@/components/OfflineBar";
import { SharedLists } from "@/components/lists/SharedLists";
import { TodoRows } from "@/components/todos/TodoRows";
import { TodoSheet } from "@/components/todos/TodoSheet";
import { AppText, Button, Card, EmptyState, IconButton, Screen, ScreenHeader } from "@/components/ui";
import { useChildren } from "@/hooks/queries/useChildren";
import { useSharedLists } from "@/hooks/queries/useSharedLists";
import { useTodos } from "@/hooks/queries/useTodos";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { useTheme } from "@/hooks/useTheme";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { useLanguage } from "@/lib/i18n";
import { groupTodos } from "@/lib/todos";
import React, { useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/** The whole to-do list: now, later and lately done. */
export function TodoPage({ onBack }: { onBack?: () => void }) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const { data: user } = useCurrentUser();
  const { data: children = [] } = useChildren(user?.id);
  const { todos, unavailable, isPending, isError, refetch } = useTodos(user?.id);
  const lists = useSharedLists(user?.id);
  const pull = usePullToRefresh(() =>
    Promise.all([refetch(), lists.refetch()]),
  );
  const [adding, setAdding] = useState({ key: 0, visible: false });
  const groups = groupTodos(todos, formatLocalDateKey(new Date()));
  const openForm = () => setAdding(({ key }) => ({ key: key + 1, visible: true }));

  const renderGroup = (group: "now" | "later" | "done") =>
    groups[group].length > 0 ? (
      <Card key={group}>
        <AppText variant="subhead" style={{ marginBottom: spacing.xs }}>
          {t(`todo.${group}`)}
        </AppText>
        <TodoRows todos={groups[group]} />
      </Card>
    ) : null;

  return (
    <Screen>
      <ScreenHeader
        title={t("todo.title")}
        showBack
        onBack={onBack}
        backFallback="/(tabs)"
        hideBell
        right={
          <IconButton icon="add" label={t("todo.new")} onPress={openForm} filled />
        }
      />
      <OfflineBar />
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
        refreshControl={<RefreshControl {...pull} />}
      >
        <PageTip tip="todos" />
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
            // Like the lists below when there are none.
            <Card>
              <AppText variant="subhead">{t("todo.tasks")}</AppText>
              <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.sm }}>
                {t("todo.emptyBody")}
              </AppText>
              <Button
                label={t("todo.new")}
                icon="add"
                size="sm"
                variant="secondary"
                onPress={openForm}
              />
            </Card>
          )
        ) : (
          (["now", "later"] as const).map(renderGroup)
        )}
        <SharedLists userId={user?.id} />
        {renderGroup("done")}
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
