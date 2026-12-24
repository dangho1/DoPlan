import { PeriodPicker, SPENT_KEYS } from "@/components/payments/PeriodPicker";
import {
  AppText,
  Card,
  EmptyState,
  ErrorState,
  ScreenHeader,
  SkeletonRow,
} from "@/components/ui";
import { getChildCalendarColor } from "@/constants/ChildColors";
import { useChildren } from "@/hooks/queries/useChildren";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useFamilyExpenses } from "@/hooks/useFamilyExpenses";
import { useTheme } from "@/hooks/useTheme";
import { formatMoney } from "@/lib/currency";
import { getPeriodStart, sumByCurrency, type Period } from "@/lib/familyExpenses";
import { getLocale, useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { useSubscription } from "@/lib/subscription";
import type { Child } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const NO_CHILDREN: Child[] = [];

/** What all children have cost together, and who owes whom. Each child is one tap away. */
export default function FamilyExpensesScreen() {
  const { t } = useLanguage();
  const router = useRouter();
  const { colors, radius, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const offline = useIsOffline();
  const { isPro } = useSubscription();
  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.id;
  const { data: children = NO_CHILDREN } = useChildren(userId);
  const { family, failed, refetching, refetch } = useFamilyExpenses(children, userId, {
    addDue: isPro,
  });
  const [period, setPeriod] = useState<Period>("month");

  const visible = useMemo(() => {
    const start = getPeriodStart(period, new Date());
    return (family?.expenses ?? []).filter(({ expense }) => expense.date >= start);
  }, [family, period]);

  const money = (amount: number, currency: string) => formatMoney(amount, currency, getLocale());
  /** Usually one sum, but one for each currency when the children have different ones. */
  const sum = (amounts: { currency: string; amount: number }[]) =>
    sumByCurrency(amounts)
      .map(({ currency, amount }) => money(amount, currency))
      .join(" + ") || money(0, children[0]?.currency ?? "");

  // Profile is another tab, and going back between tabs ends up on Home.
  const goBack = () => (from === "child" ? router.back() : router.navigate("/profile"));

  const openChild = (child: Child) =>
    router.push({
      pathname: "/child/economics",
      params: { childId: child.id, childName: child.name },
    });

  const childLine = (child: Child, amount: string) => (
    <Pressable
      key={child.id}
      accessibilityRole="button"
      accessibilityLabel={`${child.name.trim()}, ${amount}`}
      onPress={() => openChild(child)}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.sm,
        minHeight: 40,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <View
        style={{
          width: 9,
          height: 9,
          borderRadius: 5,
          backgroundColor: getChildCalendarColor(child.id, child.color),
        }}
      />
      <AppText variant="callout" numberOfLines={1} style={{ flex: 1 }}>
        {child.name.trim()}
      </AppText>
      <AppText variant="callout">{amount}</AppText>
      <Ionicons name="chevron-forward" size={16} color={colors.inkTertiary} />
    </Pressable>
  );

  const summary = family ? (
    <>
      <Card style={{ marginBottom: spacing.lg }}>
        <AppText variant="footnote" tone="secondary">
          {t(SPENT_KEYS[period])}
        </AppText>
        <AppText variant="title" style={{ marginTop: 2 }}>
          {sum(visible.map(({ expense, currency }) => ({ currency, amount: expense.amount })))}
        </AppText>
        <AppText variant="caption" tone="secondary" style={{ marginBottom: spacing.md }}>
          {t("expenses.yourPart", {
            amount: sum(visible.map(({ myPart, currency }) => ({ currency, amount: myPart }))),
          })}
        </AppText>
        <PeriodPicker value={period} onChange={setPeriod} />
        <View style={{ marginTop: spacing.sm }}>
          {children.map((child) =>
            childLine(
              child,
              money(
                visible
                  .filter((item) => item.child.id === child.id)
                  .reduce((total, { expense }) => total + expense.amount, 0),
                child.currency ?? "",
              ),
            ),
          )}
        </View>
      </Card>

      <Card style={{ marginBottom: spacing.lg }}>
        <AppText variant="subhead">{t("expenses.balance")}</AppText>
        {family.debts.length === 0 ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.sm,
              marginTop: spacing.md,
            }}
          >
            <Ionicons name="checkmark-circle" size={18} color={colors.success} />
            <AppText variant="callout" tone="primary">
              {t("expenses.allSettled")}
            </AppText>
          </View>
        ) : (
          family.debts.map((debt, index) => (
            <View
              key={`${debt.currency}-${debt.from.userId}-${debt.to.userId}`}
              style={{
                paddingTop: spacing.md,
                marginTop: index ? spacing.sm : 0,
                borderTopWidth: index ? 1 : 0,
                borderTopColor: colors.line,
              }}
            >
              <View style={{ flexDirection: "row", gap: spacing.sm }}>
                <AppText variant="callout" style={{ flex: 1 }}>
                  <AppText variant="callout" weight="600">
                    {debt.from.name}
                  </AppText>{" "}
                  {t("expenses.owes", { name: debt.to.name })}
                </AppText>
                <AppText variant="callout" weight="600" tone="danger">
                  {money(debt.amount, debt.currency)}
                </AppText>
              </View>
              {debt.waiting > 0 ? (
                <AppText variant="footnote" tone="secondary">
                  {t("expenses.waitingConfirm", { amount: money(debt.waiting, debt.currency) })}
                </AppText>
              ) : null}
              {debt.parts.map((part) => {
                const child = children.find(({ id }) => id === part.childId);
                return child ? childLine(child, money(part.amount, debt.currency)) : null;
              })}
            </View>
          ))
        )}
      </Card>
    </>
  ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <ScreenHeader title={t("expenses.title")} subtitle={t("expenses.family")} showBack onBack={goBack} />
      <FlatList
        data={visible}
        keyExtractor={({ expense }) => expense.id}
        ListHeaderComponent={summary}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refetching} onRefresh={() => void refetch()} />
        }
        contentContainerStyle={{
          paddingHorizontal: spacing.xl,
          paddingBottom: tabBarHeight + 24,
          maxWidth: 760,
          width: "100%",
          alignSelf: "center",
        }}
        ListEmptyComponent={
          family ? (
            <AppText variant="footnote" tone="secondary" align="center">
              {t("expenses.nonePeriod")}
            </AppText>
          ) : failed ? (
            <ErrorState title={t("expenses.loadFailed")} onRetry={() => void refetch()} />
          ) : offline ? (
            <EmptyState
              icon="cloud-offline-outline"
              title={t("offline.nothingSaved")}
              message={t("offline.nothingSavedBody")}
            />
          ) : (
            <View>
              <SkeletonRow />
              <SkeletonRow />
            </View>
          )
        }
        renderItem={({ item: { expense, child, currency, paid } }) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${expense.description}, ${child.name.trim()}, ${money(expense.amount, currency)}${paid ? `, ${t("expenses.paid")}` : ""}`}
            onPress={() => openChild(child)}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.md,
              backgroundColor: colors.surface,
              borderRadius: radius.lg,
              borderWidth: 1,
              borderColor: colors.line,
              paddingHorizontal: spacing.lg,
              paddingVertical: spacing.md,
              marginBottom: spacing.sm,
              opacity: pressed ? 0.9 : 1,
            })}
          >
            <View
              style={{
                width: 9,
                height: 9,
                borderRadius: 5,
                backgroundColor: getChildCalendarColor(child.id, child.color),
              }}
            />
            <View style={{ flex: 1 }}>
              <AppText
                variant="callout"
                numberOfLines={1}
                style={paid ? { textDecorationLine: "line-through" } : undefined}
              >
                {expense.description}
              </AppText>
              <AppText variant="caption" tone="secondary" numberOfLines={1}>
                {[
                  child.name.trim(),
                  new Date(`${expense.date}T00:00:00`).toLocaleDateString(getLocale(), {
                    month: "short",
                    day: "numeric",
                  }),
                  expense.payer,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </AppText>
            </View>
            <AppText variant="callout" weight="600">
              {money(expense.amount, currency)}
            </AppText>
          </Pressable>
        )}
      />
    </View>
  );
}
