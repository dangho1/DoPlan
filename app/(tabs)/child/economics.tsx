import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useTheme } from "@/hooks/useTheme";
import { useChild } from "@/hooks/queries/useChildren";
import {
  useChildParents,
  useDeleteExpense,
  useExpenses,
  useSaveExpense,
  useToggleExpensePaid,
  useUpdateChildCurrency,
} from "@/hooks/queries/useExpenses";
import type { Expense } from "@/lib/types";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useMemo, useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Button,
  Card,
  DateField,
  EmptyState,
  Field,
  IconButton,
  ScreenHeader,
  Section,
  Segmented,
  Sheet,
} from "../../../components/ui";

interface EconomicsProps {
  childName?: string;
  childId?: string;
  onBack?: () => void;
}

const CURRENCY_OPTIONS = ["SEK", "USD", "EUR", "GBP", "NOK", "DKK"] as const;
type CurrencyCode = (typeof CURRENCY_OPTIONS)[number];
const DEFAULT_CURRENCY: CurrencyCode = "SEK";

const CURRENCY_FORMAT: Record<CurrencyCode, { symbol: string; position: "prefix" | "suffix" }> = {
  USD: { symbol: "$", position: "prefix" },
  EUR: { symbol: "€", position: "prefix" },
  GBP: { symbol: "£", position: "prefix" },
  SEK: { symbol: "kr", position: "suffix" },
  NOK: { symbol: "kr", position: "suffix" },
  DKK: { symbol: "kr", position: "suffix" },
};

const isCurrencyCode = (value: string | null | undefined): value is CurrencyCode =>
  !!value && (CURRENCY_OPTIONS as readonly string[]).includes(value);

type ParentBalance = { userId: string; name: string; amount: number };
type Settlement = { from: string; to: string; amount: number };

const computeSettlements = (balances: ParentBalance[]): Settlement[] => {
  const EPSILON = 0.01;
  const creditors = balances
    .filter((balance) => balance.amount > EPSILON)
    .map((balance) => ({ ...balance }))
    .sort((a, b) => b.amount - a.amount);
  const debtors = balances
    .filter((balance) => balance.amount < -EPSILON)
    .map((balance) => ({ name: balance.name, amount: -balance.amount }))
    .sort((a, b) => b.amount - a.amount);

  const settlements: Settlement[] = [];
  let debtorIndex = 0;
  let creditorIndex = 0;

  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const amount = Math.min(debtor.amount, creditor.amount);
    if (amount > EPSILON) settlements.push({ from: debtor.name, to: creditor.name, amount });
    debtor.amount -= amount;
    creditor.amount -= amount;
    if (debtor.amount <= EPSILON) debtorIndex += 1;
    if (creditor.amount <= EPSILON) creditorIndex += 1;
  }

  return settlements;
};

export default function Economics({ childName, childId, onBack }: EconomicsProps) {
  const router = useRouter();
  const { colors, spacing, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useBottomTabBarHeight();

  const params = useLocalSearchParams<{ childName?: string; childId?: string }>();
  const resolvedChildName =
    childName ?? (typeof params.childName === "string" ? params.childName : "");
  const resolvedChildId = childId ?? (typeof params.childId === "string" ? params.childId : "");
  const handleBack = onBack ?? (() => router.back());

  const { data: currentUser } = useCurrentUser();
  const userId = currentUser?.id;
  const { data: expenses = [], isLoading } = useExpenses(resolvedChildId);
  const { data: parents = [] } = useChildParents(resolvedChildId);
  const { data: child } = useChild(resolvedChildId);
  const saveExpense = useSaveExpense(resolvedChildId);
  const deleteExpense = useDeleteExpense(resolvedChildId);
  const toggleExpensePaid = useToggleExpensePaid(resolvedChildId);
  const updateChildCurrency = useUpdateChildCurrency(resolvedChildId);

  const currency: CurrencyCode = isCurrencyCode(child?.currency) ? child.currency : DEFAULT_CURRENCY;

  const [timeFilter, setTimeFilter] = useState<"week" | "month" | "year" | "total">("month");
  const [paidFilter, setPaidFilter] = useState<"all" | "unpaid" | "paid">("all");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [payer, setPayer] = useState("");
  const [payerUserId, setPayerUserId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const parentNames = parents.map((parent) => getParentDisplayName(parent));

  function getParentDisplayName(parent: (typeof parents)[number]) {
    return (
      parent.display_name || `${parent.first_name} ${parent.last_name}`.trim() || parent.email
    );
  }

  const toLocalDate = (dateString: string) => new Date(`${dateString}T00:00:00`);

  const filteredByPeriod = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    if (timeFilter === "week") {
      const dayOfWeek = startOfToday.getDay();
      const mondayOffset = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
      const startOfWeek = new Date(startOfToday);
      startOfWeek.setDate(startOfWeek.getDate() - mondayOffset);
      return expenses.filter((expense) => toLocalDate(expense.date) >= startOfWeek);
    }
    if (timeFilter === "month") {
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      return expenses.filter((expense) => toLocalDate(expense.date) >= startOfMonth);
    }
    if (timeFilter === "year") {
      const startOfYear = new Date(now.getFullYear(), 0, 1);
      return expenses.filter((expense) => toLocalDate(expense.date) >= startOfYear);
    }
    return expenses;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenses, timeFilter]);

  const visibleExpenses = useMemo(() => {
    const list =
      paidFilter === "paid"
        ? expenses.filter((expense) => !!expense.paid)
        : paidFilter === "unpaid"
          ? expenses.filter((expense) => !expense.paid)
          : expenses;
    return [...list].sort((a, b) => (a.date < b.date ? 1 : -1));
  }, [expenses, paidFilter]);

  const formatCurrency = (value: number) => {
    const { symbol, position } = CURRENCY_FORMAT[currency];
    const formatted = value.toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return position === "prefix" ? `${symbol}${formatted}` : `${formatted} ${symbol}`;
  };

  const periodTotal = filteredByPeriod.reduce((total, expense) => total + expense.amount, 0);
  const unpaidTotal = expenses
    .filter((expense) => !expense.paid)
    .reduce((total, expense) => total + expense.amount, 0);

  const balances = useMemo(() => {
    if (parents.length < 2) return { balances: [] as ParentBalance[], fairShare: 0 };

    // Balances are keyed by user id (DOP-101). Rows saved before payers had an
    // id fall back to an exact display-name match inside this child's guardians.
    const paidByUser = new Map<string, number>(
      parents.map((parent) => [parent.user_id, 0]),
    );
    let totalMatched = 0;

    expenses.forEach((expense) => {
      let payerId: string | null = expense.payer_user_id;
      if (!payerId) {
        const normalized = expense.payer?.trim().toLowerCase();
        payerId =
          parents.find(
            (parent) =>
              getParentDisplayName(parent).trim().toLowerCase() === normalized,
          )?.user_id ?? null;
      }

      if (payerId && paidByUser.has(payerId)) {
        paidByUser.set(payerId, (paidByUser.get(payerId) ?? 0) + expense.amount);
        totalMatched += expense.amount;
      }
    });

    const fairShare = totalMatched / parents.length;
    return {
      fairShare,
      balances: parents.map((parent) => ({
        userId: parent.user_id,
        name: getParentDisplayName(parent),
        amount: (paidByUser.get(parent.user_id) ?? 0) - fairShare,
      })),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenses, parents]);

  const settlements = computeSettlements(balances.balances);

  const openAdd = () => {
    setEditing(null);
    setDescription("");
    setAmount("");
    setDate(new Date().toISOString().split("T")[0]);
    setPayer(parentNames[0] ?? "");
    setPayerUserId(parents[0]?.user_id ?? null);
    setFormError(null);
    setSheetOpen(true);
  };

  const openEdit = (expense: Expense) => {
    setEditing(expense);
    setDescription(expense.description);
    setAmount(expense.amount.toString());
    setDate(expense.date);
    setPayer(expense.payer);
    setPayerUserId(
      expense.payer_user_id ??
        parents.find(
          (parent) =>
            getParentDisplayName(parent).trim().toLowerCase() ===
            expense.payer?.trim().toLowerCase(),
        )?.user_id ??
        null,
    );
    setFormError(null);
    setSheetOpen(true);
  };

  const handleSave = () => {
    if (!description.trim()) {
      setFormError("What was this expense for?");
      return;
    }
    const numericAmount = Number.parseFloat(amount.replace(",", "."));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError("Enter an amount greater than zero.");
      return;
    }
    if (!date) {
      setFormError("Choose a date.");
      return;
    }
    if (!payer.trim()) {
      setFormError("Choose who paid.");
      return;
    }
    if (!userId) return;

    saveExpense.mutate(
      {
        expense: {
          description: description.trim(),
          amount: numericAmount,
          date,
          payer: payer.trim(),
          payer_user_id: payerUserId,
        },
        userId,
        editingId: editing?.id,
      },
      {
        onSuccess: () => {
          setSheetOpen(false);
        },
        onError: () => setFormError("Couldn't save this expense. Try again."),
      },
    );
  };

  const confirmDelete = () => {
    if (!editing) return;
    Alert.alert("Delete expense?", "This removes it for everyone sharing this child.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () =>
          deleteExpense.mutate(editing.id, {
            onSuccess: () => setSheetOpen(false),
            onError: () => Alert.alert("Couldn't delete", "Please try again."),
          }),
      },
    ]);
  };

  const handleCurrency = (code: CurrencyCode) => {
    if (code === currency) return;
    updateChildCurrency.mutate(code, {
      onError: () => Alert.alert("Couldn't update currency", "Please try again."),
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <ScreenHeader
        title="Expenses"
        subtitle={resolvedChildName || undefined}
        showBack
        onBack={handleBack}
        right={<IconButton icon="add" label="Add expense" onPress={openAdd} filled />}
      />

      {isLoading ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <AppText variant="callout" tone="secondary">
            Loading expenses…
          </AppText>
        </View>
      ) : (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: spacing.xl,
            paddingBottom: tabBarHeight + 24,
          }}
          showsVerticalScrollIndicator={false}
        >
          <Card style={{ marginBottom: spacing.lg }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "flex-start",
                justifyContent: "space-between",
              }}
            >
              <View>
                <AppText variant="footnote" tone="secondary">
                  Spent this {timeFilter === "total" ? "period" : timeFilter}
                </AppText>
                <AppText variant="title" style={{ marginTop: 2 }}>
                  {formatCurrency(periodTotal)}
                </AppText>
                <AppText variant="caption" tone="secondary">
                  {filteredByPeriod.length}{" "}
                  {filteredByPeriod.length === 1 ? "expense" : "expenses"}
                </AppText>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Change currency"
                onPress={() => {
                  const index = CURRENCY_OPTIONS.indexOf(currency);
                  const next = CURRENCY_OPTIONS[(index + 1) % CURRENCY_OPTIONS.length];
                  handleCurrency(next);
                }}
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
                <Ionicons name="swap-horizontal" size={14} color={colors.inkSecondary} />
              </Pressable>
            </View>

            <View style={{ marginTop: spacing.lg }}>
              <Segmented
                options={[
                  { value: "week", label: "Week" },
                  { value: "month", label: "Month" },
                  { value: "year", label: "Year" },
                  { value: "total", label: "All" },
                ]}
                value={timeFilter}
                onChange={setTimeFilter}
                compact
              />
            </View>
          </Card>

          <Card style={{ marginBottom: spacing.lg }}>
            <AppText variant="subhead">Balance</AppText>
            {parents.length < 2 ? (
              <AppText variant="footnote" tone="secondary" style={{ marginTop: 4 }}>
                Add another parent to this child to split costs.
              </AppText>
            ) : balances.fairShare === 0 ? (
              <AppText variant="footnote" tone="secondary" style={{ marginTop: 4 }}>
                No expenses yet.
              </AppText>
            ) : (
              <>
                <AppText variant="footnote" tone="secondary" style={{ marginTop: 4 }}>
                  Fair share {formatCurrency(balances.fairShare)} each ·{" "}
                  {formatCurrency(unpaidTotal)} unpaid
                </AppText>

                <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
                  {settlements.length === 0 ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                      <AppText variant="callout" tone="primary">
                        All settled up
                      </AppText>
                    </View>
                  ) : (
                    settlements.map((settlement) => (
                      <View
                        key={`${settlement.from}-${settlement.to}`}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: spacing.sm,
                          paddingVertical: 8,
                          borderBottomWidth: 1,
                          borderBottomColor: colors.line,
                        }}
                      >
                        <AppText variant="callout" style={{ flex: 1 }}>
                          <AppText variant="callout" weight="600">
                            {settlement.from}
                          </AppText>{" "}
                          owes {settlement.to}
                        </AppText>
                        <AppText variant="callout" weight="600" tone="danger">
                          {formatCurrency(settlement.amount)}
                        </AppText>
                      </View>
                    ))
                  )}
                </View>
              </>
            )}
          </Card>

          <View style={{ marginBottom: spacing.md }}>
            <Segmented
              options={[
                { value: "all", label: "All" },
                { value: "unpaid", label: "Unpaid" },
                { value: "paid", label: "Paid" },
              ]}
              value={paidFilter}
              onChange={setPaidFilter}
              compact
            />
          </View>

          {visibleExpenses.length === 0 ? (
            <EmptyState
              icon="wallet-outline"
              title={expenses.length === 0 ? "No expenses yet" : "Nothing here"}
              message={
                expenses.length === 0
                  ? "Track shared costs and DoPlan works out who owes whom."
                  : "Try another filter."
              }
              actionLabel={expenses.length === 0 ? "Add an expense" : undefined}
              onAction={expenses.length === 0 ? openAdd : undefined}
            />
          ) : (
            visibleExpenses.map((expense) => {
              const paid = !!expense.paid;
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
                    accessibilityLabel={paid ? "Mark as unpaid" : "Mark as paid"}
                    onPress={() =>
                      toggleExpensePaid.mutate({ expenseId: expense.id, paid: !paid })
                    }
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
                      {new Date(`${expense.date}T00:00:00`).toLocaleDateString(undefined, {
                        month: "short",
                        day: "numeric",
                      })}{" "}
                      · {expense.payer}
                    </AppText>
                  </View>

                  <AppText variant="callout" weight="600">
                    {formatCurrency(expense.amount)}
                  </AppText>
                </Pressable>
              );
            })
          )}
        </ScrollView>
      )}

      <Sheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editing ? "Edit expense" : "New expense"}
        subtitle={resolvedChildName || undefined}
        footer={
          editing ? (
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Button label="Delete" variant="ghost" onPress={confirmDelete} style={{ flex: 1 }} />
              <Button
                label="Save"
                loading={saveExpense.isPending}
                onPress={handleSave}
                style={{ flex: 2 }}
              />
            </View>
          ) : (
            <Button label="Add expense" loading={saveExpense.isPending} onPress={handleSave} />
          )
        }
      >
        <Field
          label="Description"
          value={description}
          onChangeText={(value) => {
            setDescription(value);
            setFormError(null);
          }}
          placeholder="What was it for?"
          autoCapitalize="sentences"
          autoFocus={!editing}
        />

        <Field
          label={`Amount (${currency})`}
          value={amount}
          onChangeText={(value) => {
            setAmount(value);
            setFormError(null);
          }}
          placeholder="0.00"
          keyboardType="decimal-pad"
          icon="cash-outline"
        />

        <DateField label="Date" value={date} onChange={setDate} maximumDate={new Date()} />

        <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
          Who paid?
        </AppText>
        {parentNames.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
            {parents.map((parent) => {
              const name = getParentDisplayName(parent);
              const selected = payerUserId
                ? payerUserId === parent.user_id
                : payer === name;
              return (
                <Pressable
                  key={parent.user_id}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => {
                    setPayer(name);
                    setPayerUserId(parent.user_id);
                    setFormError(null);
                  }}
                  style={{
                    paddingHorizontal: spacing.md,
                    paddingVertical: 9,
                    borderRadius: radius.pill,
                    borderWidth: 1,
                    borderColor: selected ? colors.primary : colors.line,
                    backgroundColor: selected ? colors.primarySoft : colors.surface,
                  }}
                >
                  <AppText variant="callout" tone={selected ? "primary" : "secondary"}>
                    {name}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <Field
            label=""
            value={payer}
            onChangeText={(value) => {
              setPayer(value);
              setPayerUserId(null);
            }}
            placeholder="Name of the person who paid"
            autoCapitalize="words"
            containerStyle={{ marginBottom: 0 }}
          />
        )}

        {formError ? (
          <AppText variant="footnote" tone="danger" style={{ marginTop: spacing.md }}>
            {formError}
          </AppText>
        ) : null}
      </Sheet>
    </View>
  );
}
