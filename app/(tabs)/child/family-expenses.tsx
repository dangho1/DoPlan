import { PageTip } from "@/components/PageTip";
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
import { useSharedCosts } from "@/hooks/queries/useSharedCosts";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { getPayerName } from "@/hooks/useChildBalances";
import { useFamilyExpenses } from "@/hooks/useFamilyExpenses";
import { useFreshExpenses } from "@/hooks/useFreshExpenses";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { useTheme } from "@/hooks/useTheme";
import { DEFAULT_CURRENCY, formatMoney } from "@/lib/currency";
import {
  getLooseRequests,
  getPersonTotal,
  getPeriodStart,
  getWaitingExpenses,
  groupByPerson,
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
  // What is not about a child is listed after them.
  const { groups } = useSharedCosts(userId);
  const lists = useMemo(() => [...children, ...groups], [children, groups]);
  const { family, failed, refetch } = useFamilyExpenses(lists, userId, {
    addDue: isPro,
  });
  // Also what is asked for in a chat without being about a child.
  const { data: myPayments = NO_PAYMENTS, refetch: refetchMine } = useMyPayments(userId);
  useFreshExpenses();
  const pull = usePullToRefresh(() => Promise.all([refetch(), refetchMine()]));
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
  const currencyOf = (payment: ExpenseSettlement) =>
    payment.currency ??
    children.find(({ id }) => id === getPaymentChildren(payment)[0])?.currency ??
    DEFAULT_CURRENCY;
  /** What is left to pay, one for each two people. */
  const people = family
    ? groupByPerson(
        family.debts,
        getLooseRequests(allPayments, family.debts),
        currencyOf,
        userId,
      )
    : [];

  const { visible, listed, payments } = useMemo(() => {
    const start = getPeriodStart(period, new Date());
    const all = family?.expenses ?? [];
    const waiting = getWaitingExpenses(allPayments);
    const explained = new Set(
      family?.debts.flatMap(({ reasons }) => reasons.map(({ id }) => id)) ?? [],
    );
    const visible = all
      .filter(({ expense }) => expense.date >= start)
      .map((item) => ({ ...item, paid: item.paid && !waiting.has(item.expense.id) }));
    return {
      visible,
      // What is not paid is there until it is, however old.
      listed:
        view === "toPay"
          ? // The rest is listed with whoever is to pay for it.
            all.filter(({ expense, paid }) => !paid && !explained.has(expense.id))
          : view === "paid"
            ? visible.filter(({ paid }) => paid)
            : visible,
      payments: allPayments.filter(
        (payment) => getPaymentStatus(payment) !== "cancelled" && payment.date >= start,
      ),
    };
  }, [allPayments, family, period, view]);
  const paidPayments = payments.filter(isPaid);
  const listedIds = new Set(family?.expenses.map(({ expense }) => expense.id));
  const ownCosts = payments.filter((payment) => isOwnCost(payment, listedIds));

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
      currency: currencyOf(payment),
    }));

  const parents = family?.parents ?? [];
  /** What a payment was for, when it says nothing itself. */
  const costNames = Object.fromEntries(
    (family?.expenses ?? []).map(({ expense }) => [expense.id, expense.description]),
  );

  // Profile is another tab, and going back between tabs ends up on Home.
  const goBack = () => (from === "child" ? router.back() : router.navigate("/profile"));

  const openChild = (child: Child) =>
    router.push({
      pathname: "/child/economics",
      params: { childId: child.id, childName: child.name },
    });

  /** Costs and requests without a child are one line for each currency. */
  const groupCurrencies = new Set(groups.map(({ currency }) => currency));
  const looseCosts = ownCosts.filter((payment) => !groupCurrencies.has(currencyOf(payment)));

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
      <PageTip tip="familyExpenses" style={{ marginBottom: spacing.lg }} />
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
              amount: sum(
                people.map((row) => ({
                  currency: row.currency,
                  amount: getPersonTotal(row, row.loose),
                })),
              ),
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
          {lists.map((child) =>
            childLine(
              child,
              money(
                visible
                  .filter((item) => item.child.id === child.id)
                  .reduce((total, { expense }) => total + expense.amount, 0) +
                  (groups.includes(child)
                    ? ownCosts
                        .filter((payment) => currencyOf(payment) === child.currency)
                        .reduce((total, { amount }) => total + amount, 0)
                    : 0),
                child.currency ?? "",
              ),
            ),
          )}
          {looseCosts.length > 0 ? (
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
              <AppText variant="callout">{sum(amountsOf(looseCosts))}</AppText>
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

      {view === "toPay" ? (
        people.length > 0 ? (
          <Card style={{ marginBottom: spacing.lg, paddingVertical: spacing.xs }}>
            {people.map((row) => (
              <DebtRow
                key={`${row.currency}-${row.from.userId}-${row.to.userId}`}
                debt={row}
                reasons={row.reasons}
                open={row.open}
                loose={row.loose}
                rest={row.rest}
                currency={row.currency}
                userId={userId}
                parents={family.parents}
                names={names}
                childList={children}
                ensurePro={ensurePro}
              />
            ))}
          </Card>
        ) : null
      ) : (
        <PaymentHistory
          payments={view === "paid" ? paidPayments : payments}
          parents={family.parents}
          childList={children}
          names={names}
          costNames={costNames}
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
              people.length > 0 ? null : (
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
                  getPayerName(expense, parents),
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
