import { DebtRow } from "@/components/payments/DebtRow";
import { PaymentHistory } from "@/components/payments/PaymentHistory";
import { PeriodPicker, SPENT_KEYS } from "@/components/payments/PeriodPicker";
import {
  AppText,
  Card,
  EmptyState,
  ErrorState,
  ScreenHeader,
  Segmented,
  SkeletonRow,
} from "@/components/ui";
import { getChildCalendarColor } from "@/constants/ChildColors";
import { useChildren } from "@/hooks/queries/useChildren";
import { useMyPayments, usePaymentNames, type ExpenseSettlement } from "@/hooks/queries/useExpenses";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { getPayerName } from "@/hooks/useChildBalances";
import { useFamilyExpenses } from "@/hooks/useFamilyExpenses";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { useTheme } from "@/hooks/useTheme";
import { DEFAULT_CURRENCY, formatMoney } from "@/lib/currency";
import {
  getLooseRequests,
  getPeriodStart,
  isOwnCost,
  sumByCurrency,
  type Period,
} from "@/lib/familyExpenses";
import { getLocale, useLanguage } from "@/lib/i18n";
import { useIsOffline } from "@/lib/network";
import { getPaymentChildren, getPaymentStatus, isPaid } from "@/lib/settleUp";
import { useSubscription } from "@/lib/subscription";
import type { Child } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const NO_CHILDREN: Child[] = [];
const NO_PAYMENTS: ExpenseSettlement[] = [];

/** What all children have cost together, every payment, and who owes whom. Each child is one tap away. */
export default function FamilyExpensesScreen() {
  const { t } = useLanguage();
  const router = useRouter();
  const { colors, radius, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const offline = useIsOffline();
  const { isPro, isLoading: checkingPro } = useSubscription();
  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.id;
  const { data: children = NO_CHILDREN } = useChildren(userId);
  const { family, failed, refetching, refetch } = useFamilyExpenses(children, userId, {
    addDue: isPro,
  });
  // Also what is asked for in a chat without being about a child.
  const { data: myPayments = NO_PAYMENTS, refetch: refetchMine } = useMyPayments(userId);
  const pull = usePullToRefresh(refetching, () => Promise.all([refetch(), refetchMine()]));
  const [period, setPeriod] = useState<Period>("month");

  const [view, setView] = useState<"toPay" | "paid" | "all">("toPay");

  const allPayments = useMemo(
    () =>
      [
        ...new Map(
          [...(family?.payments ?? []), ...myPayments].map((payment) => [payment.id, payment]),
        ).values(),
      ].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [family, myPayments],
  );
  const { data: names } = usePaymentNames(allPayments);
  const requests = getLooseRequests(allPayments, family?.debts ?? []);

  const { visible, listed, payments } = useMemo(() => {
    const start = getPeriodStart(period, new Date());
    const all = family?.expenses ?? [];
    const visible = all.filter(({ expense }) => expense.date >= start);
    return {
      visible,
      // What is not paid is there until it is, however old.
      listed:
        view === "toPay"
          ? all.filter(({ paid }) => !paid)
          : view === "paid"
            ? visible.filter(({ paid }) => paid)
            : visible,
      payments: allPayments.filter(
        (payment) => getPaymentStatus(payment) !== "cancelled" && payment.date >= start,
      ),
    };
  }, [allPayments, family, period, view]);
  const paidPayments = payments.filter(isPaid);
  const ownCosts = payments.filter(isOwnCost);

  const ensurePro = () => {
    if (isPro) return true;
    if (!checkingPro) router.push("/paywall");
    return false;
  };

  const money = (amount: number, currency: string) => formatMoney(amount, currency, getLocale());
  /** Usually one sum, but one for each currency when the children have different ones. */
  const sum = (amounts: { currency: string; amount: number }[]) =>
    sumByCurrency(amounts)
      .map(({ currency, amount }) => money(amount, currency))
      .join(" + ") || money(0, children[0]?.currency ?? "");

  const amountsOf = (list: readonly ExpenseSettlement[]) =>
    list.map((payment) => ({
      amount: payment.amount,
      currency:
        payment.currency ??
        children.find(({ id }) => id === getPaymentChildren(payment)[0])?.currency ??
        DEFAULT_CURRENCY,
    }));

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
          {sum([
            ...visible.map(({ expense, currency }) => ({ currency, amount: expense.amount })),
            ...amountsOf(ownCosts),
          ])}
        </AppText>
        <AppText variant="caption" tone="secondary" style={{ marginBottom: spacing.md }}>
          {t("expenses.yourPart", {
            amount: sum([
              ...visible.map(({ myPart, currency }) => ({ currency, amount: myPart })),
              ...amountsOf(ownCosts.filter(({ from_user_id }) => from_user_id === userId)),
            ]),
          })}
        </AppText>
        <PeriodPicker value={period} onChange={setPeriod} />
        <View style={{ flexDirection: "row", gap: spacing.md, marginTop: spacing.md }}>
          {[
            {
              label: t("expenses.isPaid"),
              color: colors.success,
              amount: sum(amountsOf(paidPayments)),
            },
            {
              label: t("expenses.leftToPay"),
              color: colors.danger,
              // Requests about a child are part of the debts already.
              amount: sum([...family.debts, ...amountsOf(requests.filter(isOwnCost))]),
            },
          ].map(({ label, color, amount }) => (
            <View key={label} style={{ flex: 1 }}>
              <AppText variant="caption" tone="secondary">
                {label}
              </AppText>
              <AppText variant="callout" weight="600" style={{ color }}>
                {amount}
              </AppText>
            </View>
          ))}
        </View>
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
          {ownCosts.length > 0 ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                minHeight: 40,
                paddingLeft: 9 + spacing.sm,
                paddingRight: 16 + spacing.sm,
              }}
            >
              <AppText variant="callout" style={{ flex: 1 }}>
                {t("expenses.withoutChild")}
              </AppText>
              <AppText variant="callout">{sum(amountsOf(ownCosts))}</AppText>
            </View>
          ) : null}
        </View>
      </Card>

      <View style={{ marginBottom: spacing.lg }}>
        <Segmented
          options={[
            { value: "toPay", label: t("expenses.toPay") },
            { value: "paid", label: t("expenses.isPaid") },
            { value: "all", label: t("expenses.all") },
          ]}
          value={view}
          onChange={setView}
          compact
        />
      </View>

      {view === "toPay" && family.debts.length > 0 ? (
        <Card style={{ marginBottom: spacing.lg, paddingVertical: spacing.sm }}>
          {family.debts.map((debt) => (
            <DebtRow
              key={`${debt.currency}-${debt.from.userId}-${debt.to.userId}`}
              debt={debt}
              open={debt.open}
              rest={debt.rest}
              currency={debt.currency}
              userId={userId}
              parents={family.parents}
              childList={children}
              ensurePro={ensurePro}
              details={
                <View>
                  {debt.parts.map((part) => {
                    const child = children.find(({ id }) => id === part.childId);
                    return child ? childLine(child, money(part.amount, debt.currency)) : null;
                  })}
                </View>
              }
            />
          ))}
        </Card>
      ) : null}
      {view === "toPay" ? (
        <PaymentHistory
          title={t("expenses.requests")}
          payments={requests}
          parents={family.parents}
          childList={children}
          names={names}
          userId={userId}
          alwaysNameChild
          withActions
        />
      ) : (
        <PaymentHistory
          payments={view === "paid" ? paidPayments : payments}
          parents={family.parents}
          childList={children}
          names={names}
          userId={userId}
          alwaysNameChild
        />
      )}
    </>
  ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <ScreenHeader title={t("expenses.title")} subtitle={t("expenses.family")} showBack onBack={goBack} />
      <FlatList
        data={listed}
        keyExtractor={({ expense }) => expense.id}
        ListHeaderComponent={summary}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl {...pull} />
        }
        contentContainerStyle={{
          paddingHorizontal: spacing.page,
          paddingBottom: tabBarHeight + 24,
          maxWidth: 760,
          width: "100%",
          alignSelf: "center",
        }}
        ListEmptyComponent={
          family ? (
            view === "toPay" ? (
              family.debts.length > 0 || requests.length > 0 ? null : (
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: spacing.sm,
                  }}
                >
                  <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                  <AppText variant="callout" tone="primary">
                    {t("expenses.allSettled")}
                  </AppText>
                </View>
              )
            ) : (view === "paid" ? paidPayments : payments).length > 0 ? null : (
              <AppText variant="footnote" tone="secondary" align="center">
                {t(view === "paid" ? "expenses.nonePaid" : "expenses.nonePeriod")}
              </AppText>
            )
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
            accessibilityLabel={`${expense.description}, ${child.name.trim()}, ${money(expense.amount, currency)}${view === "all" ? `, ${t(paid ? "expenses.isPaid" : "expenses.isUnpaid")}` : ""}`}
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
              <AppText variant="callout" numberOfLines={1}>
                {expense.description}
              </AppText>
              <AppText variant="caption" tone="secondary" numberOfLines={1}>
                {[
                  child.name.trim(),
                  new Date(`${expense.date}T00:00:00`).toLocaleDateString(getLocale(), {
                    month: "short",
                    day: "numeric",
                  }),
                  getPayerName(expense, family?.parents ?? []),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </AppText>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <AppText variant="callout" weight="600">
                {money(expense.amount, currency)}
              </AppText>
              {view === "all" ? (
                <AppText variant="caption" tone={paid ? "primary" : "danger"}>
                  {t(paid ? "expenses.isPaid" : "expenses.isUnpaid")}
                </AppText>
              ) : null}
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}
