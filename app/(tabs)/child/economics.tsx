import { alertFailed, alertNotSaved } from "@/lib/alertNotSaved";
import { PageTip } from "@/components/PageTip";
import { WaitingRows } from "@/components/WaitingRows";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { getLocale, useLanguage } from "@/lib/i18n";
import {
  getInterval,
  getNextDue,
} from "@/lib/recurringExpenses";
import { useTheme } from "@/hooks/useTheme";
import { useWaitingRows } from "@/hooks/queries/useOutbox";
import { useChild, useChildren } from "@/hooks/queries/useChildren";
import {
  useExpenses,
  useMaterialiseRecurringExpenses,
  useMyPayments,
  useRecurringExpenses,
  useToggleExpensePaid,
  useUpdateCurrency,
  type RecurringExpense,
} from "@/hooks/queries/useExpenses";
import {
  DEFAULT_CURRENCY,
  formatMoney,
  isCurrencyCode,
  type CurrencyCode,
} from "@/lib/currency";
import { useFormerPeople } from "@/hooks/queries/useFormerPeople";
import { useSharedCosts } from "@/hooks/queries/useSharedCosts";
import { useIsKid } from "@/hooks/queries/useKids";
import { getCountry } from "@/lib/country";
import { usesSwish } from "@/lib/paymentMethod";
import {
  getAmountInside,
  getOthersShare,
  getShares,
  withSharers,
  getDefaultSharers,
  getExpenseOwner,
  getOpenPayments,
  getRest,
} from "@/lib/settleUp";
import { PeriodPicker, SPENT_KEYS } from "@/components/payments/PeriodPicker";
import { getPeriodStart, getWaitingExpenses, type Period } from "@/lib/familyExpenses";
import { sharedCostCurrency } from "@/lib/sharedCosts";
import { useIntervalText } from "@/components/payments/RepeatField";
import { CurrencySheet } from "@/components/payments/CurrencySheet";
import { DebtRow } from "@/components/payments/DebtRow";
import { ExpenseSheet } from "@/components/payments/ExpenseSheet";
import { openReceipt } from "@/lib/receipts";
import { isInHistory, PaymentHistory } from "@/components/payments/PaymentHistory";
import { findPayerId, getParentName, getPayerName, getReasons, useChildBalances } from "@/hooks/useChildBalances";
import { useFreshExpenses } from "@/hooks/useFreshExpenses";
import type { Expense } from "@/lib/types";
import { useSubscription } from "@/lib/subscription";
import { ProUpsellCard } from "@/components/billing/ProUpsellCard";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Button,
  Card,
  formatDateInput,
  parseDateInput,
  EmptyState,
  ErrorState,
  IconButton,
  ScreenHeader,
  Segmented,
  Sheet,
} from "../../../components/ui";

interface EconomicsProps {
  childName?: string;
  childId?: string;
  onBack?: () => void;
}

export default function Economics({ childName, childId, onBack }: EconomicsProps) {
  const { t } = useLanguage();
  const formerPeople = useFormerPeople();
  const router = useRouter();
  const { colors, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();

  const params = useLocalSearchParams<{
    childName?: string;
    childId?: string;
  }>();
  const resolvedChildId = childId ?? (typeof params.childId === "string" ? params.childId : "");
  // Rent, food and the like, when it is not about a child.
  const sharedCurrency = sharedCostCurrency(resolvedChildId);
  const resolvedChildName = sharedCurrency
    ? t("expenses.withoutChild")
    : (childName ?? (typeof params.childName === "string" ? params.childName : ""));
  const handleBack = onBack ?? (() => router.back());

  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.id;
  const { isPro, isLoading: checkingPro } = useSubscription();
  const ensurePro = () => {
    if (isPro) return true;
    if (!checkingPro) router.push("/paywall");
    return false;
  };
  const {
    data: expenses = [],
    isLoading,
    isError: expensesFailed,
    refetch: refetchExpenses,
  } = useExpenses(resolvedChildId);
  const {
    parents,
    payments: settlementsHistory,
    balances,
    debts,
    openExpenses,
  } = useChildBalances(resolvedChildId);
  useFreshExpenses();
  // Someone in a chat who does not share the child can have been asked for a part.
  const { data: myPayments } = useMyPayments(userId);
  const waiting = useMemo(() => getWaitingExpenses(myPayments ?? []), [myPayments]);
  const memberIds = parents.map((parent) => parent.user_id);
  const defaultSharers = getDefaultSharers(parents, formatDateInput(new Date()));
  const { data: child } = useChild(sharedCurrency ? undefined : resolvedChildId);
  const { data: recurringExpenses = [] } = useRecurringExpenses(resolvedChildId);
  const materialiseRecurring = useMaterialiseRecurringExpenses();
  const toggleExpensePaid = useToggleExpensePaid(resolvedChildId);
  const { data: allChildren = [] } = useChildren(userId);
  const updateChildCurrency = useUpdateCurrency();

  const costCurrency = sharedCurrency ?? child?.currency;
  const currency: CurrencyCode = isCurrencyCode(costCurrency) ? costCurrency : DEFAULT_CURRENCY;
  const { groups: sharedGroups } = useSharedCosts(userId);

  const [timeFilter, setTimeFilter] = useState<Period>("month");
  const [paidFilter, setPaidFilter] = useState<"all" | "unpaid" | "paid">("all");
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [sheet, setSheet] = useState<{ key: number; open: boolean; editing: Expense | null }>({
    key: 0,
    open: false,
    editing: null,
  });
  const [recurringOpen, setRecurringOpen] = useState(false);
  /** The form for something recurring, on top of the list of them. */
  const [recurringSheet, setRecurringSheet] = useState<{
    key: number;
    open: boolean;
    editing: RecurringExpense | null;
  }>({ key: 0, open: false, editing: null });

  const getPayerId = (expense: Expense) => findPayerId(expense, parents);
  /** A tick nobody can vouch for does not count. */
  const isPaid = (expense: Expense) => {
    const payerId = getPayerId(expense);
    return (
      !!expense.paid &&
      // Undefined until expense_payments.sql has been run.
      (expense.paid_confirmed_by === undefined || !payerId || expense.paid_confirmed_by === payerId)
    );
  };

  /** Ticked off, or covered by what they have paid each other. */
  const isDone = (expense: Expense) =>
    isPaid(expense) ||
    // Only mine: there is nobody to settle it with.
    (!!sharedCurrency &&
      !openExpenses.has(expense.id) &&
      expense.shared_with?.length === 1 &&
      expense.shared_with[0] === getPayerId(expense)) ||
    (!openExpenses.has(expense.id) &&
      !waiting.has(expense.id) &&
      (expense.outside_amount > 0 ||
        getOthersShare({ ...withSharers(expense, parents), payerId: getPayerId(expense) }, memberIds) > 0) &&
      memberIds.includes(getPayerId(expense) ?? ""));

  const filteredByPeriod = useMemo(() => {
    const start = getPeriodStart(timeFilter, new Date());
    return expenses.filter((expense) => expense.date >= start);
  }, [expenses, timeFilter]);

  const isWaiting = useWaitingRows("expenses").some(({ row }) => row.child_id === resolvedChildId);
  const visibleExpenses = useMemo(() => {
    const list =
      paidFilter === "paid"
        ? expenses.filter(isDone)
        : paidFilter === "unpaid"
          ? expenses.filter((expense) => !isDone(expense))
          : expenses;
    return [...list].sort((a, b) => (a.date < b.date ? 1 : -1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenses, paidFilter, parents, openExpenses, waiting]);

  const formatCurrency = (value: number) => formatMoney(value, currency, getLocale());

  const periodTotal = filteredByPeriod.reduce((total, expense) => total + expense.amount, 0);
  const unpaidTotal = expenses
    .filter((expense) => !isDone(expense))
    .reduce((total, expense) => total + expense.amount, 0);

  /** What this user stands for of what is not settled yet. */
  const myPart = expenses.reduce((total, expense) => {
    const payerId = getPayerId(expense);
    const mine = getShares(withSharers(expense, parents), memberIds).find(({ id }) => id === userId);
    if (!payerId || !mine || isDone(expense)) return total;
    return total + getAmountInside(expense) * mine.part;
  }, 0);

  const swish = usesSwish(getCountry());

  // Guardians add what things cost. A child asks for their money in the chat.
  const isKid = useIsKid(resolvedChildId);
  /** A child's currency can be changed by the guardians. */
  const fixedCurrency = isKid || !!sharedCurrency;
  const openSheet = (editing: Expense | null) =>
    setSheet(({ key }) => ({ key: key + 1, open: true, editing }));
  const openAdd = () => {
    if (ensurePro()) openSheet(null);
  };

  /** Says who decides, and returns false, when it is someone else. */
  const ensureMine = (expense: Expense) => {
    const owner = getExpenseOwner(
      expense,
      parents.map((parent) => parent.user_id),
    );
    if (!owner || owner === userId) return true;
    const name = settlementName(owner).trim();
    Alert.alert(t("expenses.onlyPayer", { name }), t("expenses.onlyPayerBody", { name }));
    return false;
  };

  const openEdit = (expense: Expense) => {
    if (ensurePro() && ensureMine(expense)) openSheet(expense);
  };

  // Create this month's row for any due recurring template (idempotent).
  const materialisedRef = useRef(false);
  useEffect(() => {
    if (!isPro || materialisedRef.current || recurringExpenses.length === 0) return;
    materialisedRef.current = true;
    materialiseRecurring.mutate(recurringExpenses);
  }, [isPro, recurringExpenses, materialiseRecurring]);

  const confirmPaid = (expense: Expense) => {
    if (!userId || !ensureMine(expense)) return;
    const paid = isPaid(expense);
    const save = () =>
      toggleExpensePaid.mutate(
        { expenseId: expense.id, paid: !paid, userId },
        { onError: () => alertNotSaved() },
      );
    // Someone outside the app paid: nobody owes anybody anything.
    if (getPayerId(expense) !== userId) return save();
    const share = getOthersShare(
      { ...withSharers(expense, parents), amount: getAmountInside(expense), payerId: userId },
      memberIds,
    );
    if (share === 0) return save();

    const owed = Math.max(
      0,
      balances.find((balance) => balance.userId === userId)?.amount ?? 0,
    );
    // Ticking it off as well would count the same money twice.
    if (!paid && owed < share - 0.01) {
      Alert.alert(
        t("expenses.alreadySettled"),
        t("expenses.alreadySettledBody", { amount: formatCurrency(owed) }),
      );
      return;
    }
    const values = { amount: formatCurrency(share), what: expense.description };
    Alert.alert(
      t(paid ? "expenses.untickTitle" : "expenses.tickTitle"),
      t(paid ? "expenses.untickBody" : "expenses.tickBody", values),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t(paid ? "expenses.untickYes" : "payments.gotYes"), onPress: save },
      ],
    );
  };

  /** "Andy pays all of it", or nothing when everyone splits it. */
  const shareText = (
    expense: Pick<Expense, "amount"> &
      Partial<Pick<Expense, "shared_with" | "share_weights" | "outside_amount">>,
  ) => {
    const amount = getAmountInside(expense);
    if (expense.outside_amount) {
      return [
        t("expenses.outsidePart", { amount: formatCurrency(expense.outside_amount) }),
        ...getShares(expense, memberIds)
          .filter(() => amount > 0)
          .map(({ id, part }) => `${settlementName(id)} ${formatCurrency(amount * part)}`),
      ].join(", ");
    }
    const everyone = !expense.shared_with && !expense.share_weights;
    const people = everyone
      ? defaultSharers.map((id) => ({ id, part: 1 / defaultSharers.length }))
      : getShares(expense, memberIds);
    if (people.length === 1) return t("expenses.shareWhole", { name: settlementName(people[0].id) });
    if (expense.share_weights) {
      return people
        .map(({ id, part }) => `${settlementName(id)} ${formatCurrency(expense.amount * part)}`)
        .join(", ");
    }
    return everyone || people.length === memberIds.length
      ? null
      : t("expenses.shareOf", { names: people.map(({ id }) => settlementName(id)).join(", ") });
  };

  const intervalText = useIntervalText();

  const recurringText = (template: RecurringExpense) => {
    const next = parseDateInput(getNextDue(template, formatDateInput(new Date())));
    return [
      formatCurrency(template.amount),
      intervalText(getInterval(template)),
      next && t("expenses.nextDue", {
        date: next.toLocaleDateString(getLocale(), { day: "numeric", month: "short" }),
      }),
    ]
      .filter(Boolean)
      .join(" · ");
  };

  const openRecurring = (editing: RecurringExpense | null) => {
    if (editing && editing.user_id !== userId) {
      const name = settlementName(editing.user_id).trim();
      Alert.alert(t("expenses.onlyPayer", { name }), t("expenses.recurringOnlyOwner", { name }));
      return;
    }
    setRecurringSheet(({ key }) => ({ key: key + 1, open: true, editing }));
  };

  const settlementName = (id: string) => {
    const parent = parents.find((entry) => entry.user_id === id);
    return parent ? getParentName(parent) : formerPeople[id] || t("child.guardian");
  };

  const handleCurrency = (code: CurrencyCode) => {
    setCurrencyOpen(false);
    if (code === currency) return;
    if (!resolvedChildId) return;
    updateChildCurrency.mutate({ childIds: [resolvedChildId], currency: code }, {
      onError: () => alertFailed(t("expenses.currencyFailed")),
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <ScreenHeader
        title={t("expenses.title")}
        // Whoever has no children knows that it is without them.
        subtitle={(sharedCurrency && allChildren.length === 0 ? "" : resolvedChildName) || undefined}
        showBack
        onBack={handleBack}
        right={
          isKid ? undefined : (
            <View style={{ flexDirection: "row", gap: spacing.sm }}>
              <IconButton
                icon="repeat"
                label={t("expenses.recurring")}
                onPress={() => {
                  if (!ensurePro()) return;
                  setRecurringOpen(true);
                }}
              />
              <IconButton icon="add" label={t("expenses.add")} onPress={openAdd} filled />
            </View>
          )
        }
      />

      {isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <AppText variant="callout" tone="secondary">
            {t("expenses.loading")}
          </AppText>
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: spacing.page,
            paddingBottom: tabBarHeight + 24,
            maxWidth: 760,
            width: "100%",
            alignSelf: "center",
          }}
          showsVerticalScrollIndicator={false}
        >
          <PageTip tip="expenses" style={{ marginBottom: spacing.lg }} />
          <WaitingRows table="expenses" childId={resolvedChildId} loaded={expenses} />
          {!isPro && !checkingPro ? <ProUpsellCard /> : null}

          <Card style={{ marginBottom: spacing.lg }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                justifyContent: "space-between",
              }}
            >
              <View style={{ flex: 1 }}>
                <AppText variant="footnote" tone="secondary">
                  {t(SPENT_KEYS[timeFilter])}
                </AppText>
                <AppText variant="title" style={{ marginTop: 2 }}>
                  {formatCurrency(periodTotal)}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  {filteredByPeriod.length === 1
                    ? t("expenses.countOne")
                    : t("expenses.countMany", { count: `${filteredByPeriod.length}` })}
                </AppText>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("expenses.changeCurrency")}
                disabled={fixedCurrency}
                onPress={() => setCurrencyOpen(true)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: radius.pill,
                  backgroundColor: colors.surfaceSunken,
                }}
              >
                <AppText variant="caption">{currency}</AppText>
                {fixedCurrency ? null : (
                  <Ionicons name="chevron-down" size={14} color={colors.inkSecondary} />
                )}
              </Pressable>
            </View>

            <View style={{ marginTop: spacing.lg }}>
              <PeriodPicker value={timeFilter} onChange={setTimeFilter} />
            </View>
            {allChildren.length + Math.max(sharedGroups.length, sharedCurrency ? 1 : 0) > 1 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${t("expenses.title")}. ${t("expenses.family")}`}
                hitSlop={8}
                onPress={() =>
                  router.push({ pathname: "/child/family-expenses", params: { from: "child" } })
                }
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  marginTop: spacing.md,
                }}
              >
                <AppText variant="footnote" weight="600" tone="primary">
                  {t("expenses.family")}
                </AppText>
                <Ionicons name="chevron-forward" size={14} color={colors.primary} />
              </Pressable>
            ) : null}
          </Card>

          <Card style={{ marginBottom: spacing.lg }}>
            <AppText variant="subhead">{t("expenses.balance")}</AppText>
            {parents.length < 2 ? (
              <AppText variant="footnote" tone="secondary" style={{ marginTop: 4 }}>
                {t(sharedCurrency ? "expenses.sharedNobody" : "expenses.needParent")}
              </AppText>
            ) : expenses.length === 0 ? (
              <AppText variant="footnote" tone="secondary" style={{ marginTop: 4 }}>
                {t("expenses.noneYet")}
              </AppText>
            ) : (
              <>
                <AppText variant="footnote" tone="secondary" style={{ marginTop: 4 }}>
                  {t("expenses.fairShare", {
                    share: formatCurrency(myPart),
                    unpaid: formatCurrency(unpaidTotal),
                  })}
                </AppText>

                <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
                  {expenses.some(({ id }) => waiting.has(id)) ? (
                    <AppText variant="callout" tone="secondary">
                      {t("expenses.waitingOutside")}
                    </AppText>
                  ) : debts.length === 0 ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                      <AppText variant="callout" tone="primary">
                        {t("expenses.allSettled")}
                      </AppText>
                    </View>
                  ) : null}
                  {debts.map((debt) => {
                    const open = getOpenPayments(settlementsHistory, debt, resolvedChildId);
                    const rest = getRest(debt, open, resolvedChildId);
                    return (
                      <DebtRow
                        key={`${debt.from.userId}-${debt.to.userId}`}
                        debt={debt}
                        reasons={getReasons(
                          resolvedChildId,
                          { parents, expenses, openExpenses },
                          debt,
                        )}
                        open={open}
                        rest={{
                          ...rest,
                          parts: [{ childId: resolvedChildId, amount: rest.amount }],
                        }}
                        currency={currency}
                        userId={userId}
                        parents={parents}
                        childList={allChildren}
                        ensurePro={ensurePro}
                      />
                    );
                  })}
                  {swish && !sharedCurrency && currency !== "SEK" && debts.length > 0 ? (
                    <AppText
                      variant="caption"
                      tone="primary"
                      accessibilityRole="button"
                      onPress={() => setCurrencyOpen(true)}
                    >
                      {t("expenses.swishOnlySek")}
                    </AppText>
                  ) : null}
                </View>
              </>
            )}
          </Card>

          <PaymentHistory
            payments={settlementsHistory.filter(isInHistory)}
            parents={parents}
            childList={allChildren}
            costNames={Object.fromEntries(expenses.map(({ id, description }) => [id, description]))}
            userId={userId}
          />

          <View style={{ marginBottom: spacing.md }}>
            <Segmented
              options={[
                { value: "unpaid", label: t("expenses.isUnpaid") },
                { value: "paid", label: t("expenses.isPaid") },
                { value: "all", label: t("expenses.all") },
              ]}
              value={paidFilter}
              onChange={setPaidFilter}
              compact
            />
          </View>

          {expensesFailed && expenses.length === 0 ? (
            <ErrorState
              title={t("expenses.loadFailed")}
              onRetry={() => refetchExpenses()}
            />
          ) : expenses.length === 0 && isWaiting ? null : visibleExpenses.length === 0 ? (
            <EmptyState
              icon="wallet-outline"
              title={expenses.length === 0 ? t("expenses.emptyTitle") : t("expenses.emptyFiltered")}
              message={
                expenses.length === 0
                  ? isKid
                    ? undefined
                    : t("expenses.emptyMessage")
                  : t("expenses.emptyFilteredMessage")
              }
              actionLabel={expenses.length === 0 && !isKid ? t("expenses.emptyAction") : undefined}
              onAction={expenses.length === 0 && !isKid ? openAdd : undefined}
            />
          ) : (
            visibleExpenses.map((expense) => {
              const paid = isDone(expense);
              return (
                <Pressable
                  key={expense.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${expense.description}, ${formatCurrency(expense.amount)}`}
                  onPress={() => openEdit(expense)}
                  style={({ pressed }) => ({
                    flexDirection: "row",
                    alignItems: "center",
                    gap: spacing.md,
                    backgroundColor: colors.surface,
                    borderRadius: radius.lg,
                    borderWidth: 1,
                    borderColor: colors.line,
                    padding: spacing.lg,
                    marginBottom: spacing.sm,
                    opacity: pressed ? 0.9 : 1,
                  })}
                >
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: paid }}
                    accessibilityLabel={paid ? t("expenses.markUnpaid") : t("expenses.markPaid")}
                    onPress={() => confirmPaid(expense)}
                    hitSlop={8}
                    style={{
                      width: 26,
                      height: 26,
                      borderRadius: 13,
                      borderWidth: 2,
                      borderColor: paid ? colors.success : colors.lineStrong,
                      backgroundColor: paid ? colors.success : "transparent",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {paid ? <Ionicons name="checkmark" size={15} color="#FFFFFF" /> : null}
                  </Pressable>

                  <View style={{ flex: 1 }}>
                    <AppText
                      variant="callout"
                      numberOfLines={1}
                      style={paid ? { textDecorationLine: "line-through" } : undefined}
                    >
                      {expense.description}
                    </AppText>
                    <AppText variant="caption" tone="secondary" style={{ marginTop: 2 }}>
                      {new Date(`${expense.date}T00:00:00`).toLocaleDateString(getLocale(), {
                        month: "short",
                        day: "numeric",
                      })}{" "}
                      ·{" "}
                      {[getPayerName(expense, parents), shareText(expense)]
                        .filter(Boolean)
                        .join(" · ")}
                    </AppText>
                  </View>

                  {expense.receipt_url ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("expenses.viewReceipt")}
                      onPress={() => openReceipt(expense.receipt_url!)}
                      hitSlop={8}
                    >
                      <Ionicons
                        name="document-attach-outline"
                        size={18}
                        color={colors.inkSecondary}
                      />
                    </Pressable>
                  ) : null}

                  <AppText variant="callout" weight="600">
                    {formatCurrency(expense.amount)}
                  </AppText>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      )}

      <CurrencySheet
        visible={currencyOpen}
        onClose={() => setCurrencyOpen(false)}
        value={currency}
        onChange={handleCurrency}
      />

      {userId && sheet.key > 0 ? (
        <ExpenseSheet
          key={sheet.key}
          visible={sheet.open}
          onClose={() => setSheet((current) => ({ ...current, open: false }))}
          userId={userId}
          childId={resolvedChildId}
          editing={sheet.editing}
        />
      ) : null}

      <Sheet
        visible={recurringOpen}
        onClose={() => setRecurringOpen(false)}
        title={t("expenses.recurring")}
        subtitle={t("expenses.recurringSubtitle")}
        footer={
          <Button label={t("expenses.recurringAdd")} onPress={() => openRecurring(null)} />
        }
      >
        {recurringExpenses.length === 0 ? (
          <AppText variant="footnote" tone="secondary" style={{ marginBottom: spacing.lg }}>
            {t("expenses.recurringEmpty")}
          </AppText>
        ) : (
          recurringExpenses.map((template) => (
            <View
              key={template.id}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                paddingVertical: spacing.md,
                borderBottomWidth: 1,
                borderBottomColor: colors.line,
              }}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityHint={t("expenses.recurringEdit")}
                onPress={() => openRecurring(template)}
                style={{ flex: 1 }}
              >
                <AppText variant="callout">
                  {template.description}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  {recurringText(template)}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  {[
                    t("payments.pays", {
                      name: template.payer_user_id
                        ? settlementName(template.payer_user_id)
                        : template.payer,
                    }),
                    shareText(template),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </AppText>
              </Pressable>
              <Ionicons name="chevron-forward" size={16} color={colors.inkTertiary} />
            </View>
          ))
        )}

        {userId && recurringSheet.key > 0 ? (
          <ExpenseSheet
            key={recurringSheet.key}
            visible={recurringSheet.open}
            onClose={() => setRecurringSheet((current) => ({ ...current, open: false }))}
            userId={userId}
            childId={resolvedChildId}
            editingRecurring={recurringSheet.editing}
            repeating
          />
        ) : null}
      </Sheet>
    </View>
  );
}
