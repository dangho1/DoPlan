import { WaitingRows } from "@/components/WaitingRows";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { getLocale, translate, useLanguage } from "@/lib/i18n";
import { useTheme } from "@/hooks/useTheme";
import { useChild } from "@/hooks/queries/useChildren";
import {
  useChildParents,
  useDeleteExpense,
  useDeleteRecurringExpense,
  useDeleteSettlement,
  useExpenseSettlements,
  useExpenses,
  useMaterialiseRecurringExpenses,
  useRecordSettlement,
  useRecurringExpenses,
  useSaveExpense,
  useSaveRecurringExpense,
  useToggleExpensePaid,
  useUpdateChildCurrency,
} from "@/hooks/queries/useExpenses";
import {
  CURRENCIES,
  CURRENCY_CODES,
  DEFAULT_CURRENCY,
  isCurrencyCode,
  type CurrencyCode,
} from "@/lib/currency";
import { getRegion } from "@/lib/region";
import { applyPayments, getDebts, type Balance, type Debt } from "@/lib/settleUp";
import { swishNumber, swishUrl } from "@/lib/swish";
import type { Expense } from "@/lib/types";
import { supabase } from "@/lib/supabase";
import { useSubscription } from "@/lib/subscription";
import { ProUpsellCard } from "@/components/billing/ProUpsellCard";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, AppState, Linking, Pressable, ScrollView, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ensurePhotoPermission } from "@/lib/photoPermission";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Button,
  Card,
  Chip,
  DateField,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  ScreenHeader,
  Section,
  Segmented,
  Sheet,
  SkeletonRow,
} from "../../../components/ui";

interface EconomicsProps {
  childName?: string;
  childId?: string;
  onBack?: () => void;
}

const EXPENSE_CATEGORIES = [
  { value: "school", labelKey: "expenses.catSchool" },
  { value: "activities", labelKey: "expenses.catActivities" },
  { value: "health", labelKey: "expenses.catHealth" },
  { value: "clothes", labelKey: "expenses.catClothes" },
  { value: "food", labelKey: "expenses.catFood" },
  { value: "travel", labelKey: "expenses.catTravel" },
  { value: "gifts", labelKey: "expenses.catGifts" },
  { value: "other", labelKey: "expenses.catOther" },
] as const;

const categoryLabel = (value: string | null | undefined) =>
  translate(
    EXPENSE_CATEGORIES.find((category) => category.value === value)?.labelKey ??
      "expenses.catOther",
  );

const SPENT_KEYS = {
  week: "expenses.spentWeek",
  month: "expenses.spentMonth",
  year: "expenses.spentYear",
  total: "expenses.spentTotal",
} as const;

export default function Economics({ childName, childId, onBack }: EconomicsProps) {
  const { t } = useLanguage();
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
  const { data: parents = [] } = useChildParents(resolvedChildId);
  const { data: child } = useChild(resolvedChildId);
  const saveExpense = useSaveExpense(resolvedChildId);
  const { data: recurringExpenses = [] } = useRecurringExpenses(resolvedChildId);
  const saveRecurringExpense = useSaveRecurringExpense(resolvedChildId);
  const deleteRecurringExpense = useDeleteRecurringExpense(resolvedChildId);
  const materialiseRecurring = useMaterialiseRecurringExpenses(resolvedChildId);
  const { data: settlementsHistory = [] } = useExpenseSettlements(resolvedChildId);
  const recordSettlement = useRecordSettlement(resolvedChildId);
  const deleteSettlement = useDeleteSettlement(resolvedChildId);
  const deleteExpense = useDeleteExpense(resolvedChildId);
  const toggleExpensePaid = useToggleExpensePaid(resolvedChildId);
  const updateChildCurrency = useUpdateChildCurrency(resolvedChildId);

  const currency: CurrencyCode = isCurrencyCode(child?.currency) ? child.currency : DEFAULT_CURRENCY;

  const [timeFilter, setTimeFilter] = useState<"week" | "month" | "year" | "total">("month");
  const [paidFilter, setPaidFilter] = useState<"all" | "unpaid" | "paid">("all");
  const [currencyOpen, setCurrencyOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [payer, setPayer] = useState("");
  const [payerUserId, setPayerUserId] = useState<string | null>(null);
  const [category, setCategory] = useState<string>("other");
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [recDescription, setRecDescription] = useState("");
  const [recAmount, setRecAmount] = useState("");
  const [recDay, setRecDay] = useState("1");
  const [recCategory, setRecCategory] = useState<string>("other");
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
    const { symbol, position } = CURRENCIES[currency];
    const formatted = value.toLocaleString(getLocale(), {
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
    if (parents.length < 2) return { balances: [] as Balance[], fairShare: 0 };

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
      balances: applyPayments(
        parents.map((parent) => ({
          userId: parent.user_id,
          name: getParentDisplayName(parent),
          amount: (paidByUser.get(parent.user_id) ?? 0) - fairShare,
        })),
        settlementsHistory,
      ),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenses, parents, settlementsHistory]);

  const debts = getDebts(balances.balances);

  // Swish is Swedish: it only shows for kronor, to someone who can have it.
  const inSweden = getRegion() === "SE";
  const getSwishNumber = (debt: Debt) =>
    currency === "SEK" && debt.from.userId === userId
      ? swishNumber(
          parents.find((parent) => parent.user_id === debt.to.userId)?.phone_number,
          inSweden,
        )
      : null;
  // Only worth mentioning where people use Swish.
  const withoutSwish =
    inSweden && currency === "SEK"
      ? debts
          .filter((debt) => debt.from.userId === userId && !getSwishNumber(debt))
          .map((debt) => debt.to.name.trim())
      : [];

  const openAdd = () => {
    if (!ensurePro()) return;
    setEditing(null);
    setDescription("");
    setAmount("");
    setDate(new Date().toISOString().split("T")[0]);
    setPayer(parentNames[0] ?? "");
    setPayerUserId(parents[0]?.user_id ?? null);
    setCategory("other");
    setReceiptUrl(null);
    setFormError(null);
    setSheetOpen(true);
  };

  const openEdit = (expense: Expense) => {
    if (!ensurePro()) return;
    setEditing(expense);
    setDescription(expense.description);
    setAmount(expense.amount.toString());
    setDate(expense.date);
    setPayer(expense.payer);
    setCategory(expense.category ?? "other");
    setReceiptUrl(expense.receipt_url);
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
    if (!ensurePro()) return;
    if (!description.trim()) {
      setFormError(t("expenses.needDescription"));
      return;
    }
    const numericAmount = Number.parseFloat(amount.replace(",", "."));
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError(t("expenses.needAmount"));
      return;
    }
    if (!date) {
      setFormError(t("expenses.needDate"));
      return;
    }
    if (!payer.trim()) {
      setFormError(t("expenses.needPayer"));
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
          category,
          receipt_url: receiptUrl,
        },
        userId,
        editingId: editing?.id,
      },
      {
        onSuccess: () => {
          setSheetOpen(false);
        },
        onError: () => setFormError(t("expenses.saveFailed")),
      },
    );
  };

  const confirmDelete = () => {
    if (!editing) return;
    Alert.alert(t("expenses.deleteTitle"), t("expenses.deleteBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () =>
          deleteExpense.mutate(editing.id, {
            onSuccess: () => setSheetOpen(false),
            onError: () => Alert.alert(t("common.deleteFailed"), t("common.tryAgain")),
          }),
      },
    ]);
  };

  // Create this month's row for any due recurring template (idempotent).
  const materialisedRef = useRef(false);
  useEffect(() => {
    if (!isPro || materialisedRef.current || recurringExpenses.length === 0) return;
    materialisedRef.current = true;
    materialiseRecurring.mutate(recurringExpenses);
  }, [isPro, recurringExpenses, materialiseRecurring]);

  const pickReceipt = async () => {
    if (!(await ensurePhotoPermission())) return;

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.6,
    });

    if (result.canceled || !result.assets[0] || !resolvedChildId) return;

    setUploadingReceipt(true);
    try {
      const asset = result.assets[0];
      const response = await fetch(asset.uri);
      const bytes = await response.arrayBuffer();
      const path = `${resolvedChildId}/${Date.now()}.jpg`;

      const { error } = await supabase.storage
        .from("receipts")
        .upload(path, bytes, { contentType: "image/jpeg", upsert: false });

      if (error) throw error;
      setReceiptUrl(path);
    } catch {
      Alert.alert(t("expenses.receiptFailed"), t("common.tryAgain"));
    } finally {
      setUploadingReceipt(false);
    }
  };

  const openReceipt = async (path: string) => {
    try {
      const { data, error } = await supabase.storage
        .from("receipts")
        .createSignedUrl(path, 120);

      if (error || !data?.signedUrl) throw error;
      await Linking.openURL(data.signedUrl);
    } catch {
      Alert.alert(t("expenses.receiptOpenFailed"), t("common.tryAgain"));
    }
  };

  const recordDebt = ({ from, to, amount: sum }: Debt) => {
    if (!userId) return;
    recordSettlement.mutate(
      { fromUserId: from.userId, toUserId: to.userId, amount: sum, userId },
      { onError: () => Alert.alert(t("expenses.recordFailed"), t("common.tryAgain")) },
    );
  };

  const confirmSettlement = (debt: Debt) => {
    if (!ensurePro()) return;
    Alert.alert(
      t("expenses.recordTitle"),
      t("expenses.recordBody", {
        from: debt.from.name,
        to: debt.to.name,
        amount: formatCurrency(debt.amount),
      }),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("expenses.record"), onPress: () => recordDebt(debt) },
      ],
    );
  };

  // Swish does not tell the app how it went, so it asks on the way back.
  const askAfterSwish = (debt: Debt) =>
    Alert.alert(
      t("expenses.swishDoneTitle"),
      t("expenses.swishDoneBody", { amount: formatCurrency(debt.amount), name: debt.to.name }),
      [
        { text: t("expenses.swishNotPaid"), style: "cancel" },
        { text: t("expenses.swishPaid"), onPress: () => recordDebt(debt) },
      ],
    );

  const payWithSwish = async (debt: Debt, number: string) => {
    if (!ensurePro()) return;
    let left = false;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") left = true;
      if (state !== "active" || !left) return;
      subscription.remove();
      askAfterSwish(debt);
    });
    try {
      await Linking.openURL(
        swishUrl({ number, amount: debt.amount, message: `DoPlan ${resolvedChildName.trim()}` }),
      );
    } catch {
      subscription.remove();
      Alert.alert(t("expenses.swishFailed"), t("common.tryAgain"));
    }
  };

  const confirmDeleteSettlement = (id: string) =>
    Alert.alert(t("expenses.undoPaymentTitle"), t("expenses.undoPaymentBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () =>
          deleteSettlement.mutate(id, {
            onError: () => Alert.alert(t("common.deleteFailed"), t("common.tryAgain")),
          }),
      },
    ]);

  const saveRecurring = () => {
    if (!recDescription.trim()) {
      Alert.alert(t("expenses.recurringNameTitle"), t("expenses.recurringNameBody"));
      return;
    }
    const amount = Number.parseFloat(recAmount.replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) {
      Alert.alert(t("expenses.checkAmount"), t("expenses.needAmount"));
      return;
    }
    const day = Number.parseInt(recDay, 10);
    if (!Number.isFinite(day) || day < 1 || day > 28) {
      Alert.alert(t("expenses.checkDay"), t("expenses.checkDayBody"));
      return;
    }
    if (!userId) return;

    saveRecurringExpense.mutate(
      {
        template: {
          description: recDescription.trim(),
          amount,
          category: recCategory,
          payer: payer || parentNames[0] || t("child.guardian"),
          payer_user_id: payerUserId ?? parents[0]?.user_id ?? null,
          day_of_month: day,
          start_date: new Date().toISOString().split("T")[0],
        },
        userId,
      },
      {
        onSuccess: () => {
          setRecDescription("");
          setRecAmount("");
          setRecDay("1");
          setRecCategory("other");
        },
        onError: () =>
          Alert.alert(t("common.saveFailed"), t("common.tryAgain")),
      },
    );
  };

  const settlementName = (id: string) => {
    const balance = balances.balances.find((entry) => entry.userId === id);
    if (balance) return balance.name;

    const parent = parents.find((entry) => entry.user_id === id);
    return parent ? getParentDisplayName(parent) : t("child.guardian");
  };

  const handleCurrency = (code: CurrencyCode) => {
    setCurrencyOpen(false);
    if (code === currency) return;
    updateChildCurrency.mutate(code, {
      onError: () => Alert.alert(t("expenses.currencyFailed"), t("common.tryAgain")),
    });
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <ScreenHeader
        title={t("expenses.title")}
        subtitle={resolvedChildName || undefined}
        showBack
        onBack={handleBack}
        right={
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <IconButton
              icon="repeat"
              label={t("expenses.recurring")}
              onPress={() => {
                if (ensurePro()) setRecurringOpen(true);
              }}
            />
            <IconButton icon="add" label={t("expenses.add")} onPress={openAdd} filled />
          </View>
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
            paddingHorizontal: spacing.xl,
            paddingBottom: tabBarHeight + 24,
            maxWidth: 760,
            width: "100%",
            alignSelf: "center",
          }}
          showsVerticalScrollIndicator={false}
        >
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
              <View>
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
                <Ionicons name="chevron-down" size={14} color={colors.inkSecondary} />
              </Pressable>
            </View>

            <View style={{ marginTop: spacing.lg }}>
              <Segmented
                options={[
                  { value: "week", label: t("expenses.week") },
                  { value: "month", label: t("expenses.month") },
                  { value: "year", label: t("expenses.year") },
                  { value: "total", label: t("expenses.allTime") },
                ]}
                value={timeFilter}
                onChange={setTimeFilter}
                compact
              />
            </View>
          </Card>

          <Card style={{ marginBottom: spacing.lg }}>
            <AppText variant="subhead">{t("expenses.balance")}</AppText>
            {parents.length < 2 ? (
              <AppText variant="footnote" tone="secondary" style={{ marginTop: 4 }}>
                {t("expenses.needParent")}
              </AppText>
            ) : balances.fairShare === 0 ? (
              <AppText variant="footnote" tone="secondary" style={{ marginTop: 4 }}>
                {t("expenses.noneYet")}
              </AppText>
            ) : (
              <>
                <AppText variant="footnote" tone="secondary" style={{ marginTop: 4 }}>
                  {t("expenses.fairShare", {
                    share: formatCurrency(balances.fairShare),
                    unpaid: formatCurrency(unpaidTotal),
                  })}
                </AppText>

                <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
                  {debts.length === 0 ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                      <AppText variant="callout" tone="primary">
                        {t("expenses.allSettled")}
                      </AppText>
                    </View>
                  ) : (
                    debts.map((debt) => {
                      const number = getSwishNumber(debt);
                      return (
                        <View
                          key={`${debt.from.userId}-${debt.to.userId}`}
                          style={{
                            gap: spacing.sm,
                            paddingVertical: 8,
                            borderBottomWidth: 1,
                            borderBottomColor: colors.line,
                          }}
                        >
                          <View
                            style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}
                          >
                            <AppText variant="callout" style={{ flex: 1 }}>
                              <AppText variant="callout" weight="600">
                                {debt.from.name}
                              </AppText>{" "}
                              {t("expenses.owes", { name: debt.to.name })}
                            </AppText>
                            <AppText variant="callout" weight="600" tone="danger">
                              {formatCurrency(debt.amount)}
                            </AppText>
                            <Button
                              label={t("expenses.settle")}
                              size="sm"
                              variant="secondary"
                              onPress={() => confirmSettlement(debt)}
                            />
                          </View>
                          {number ? (
                            <Button
                              label={t("expenses.swish")}
                              size="sm"
                              onPress={() => void payWithSwish(debt, number)}
                            />
                          ) : null}
                        </View>
                      );
                    })
                  )}
                  {withoutSwish.length > 0 ? (
                    <AppText variant="caption" tone="secondary">
                      {t("expenses.swishNoNumber", { name: withoutSwish.join(", ") })}
                    </AppText>
                  ) : null}
                </View>
              </>
            )}
          </Card>

          {settlementsHistory.length > 0 ? (
            <Card style={{ marginBottom: spacing.lg }}>
              <AppText variant="subhead">{t("expenses.settledUp")}</AppText>
              {settlementsHistory.slice(0, 5).map((settlement) => (
                <View
                  key={settlement.id}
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
                  <View style={{ flex: 1 }}>
                    <AppText variant="callout">
                      {t("expenses.paidTo", {
                        from: settlementName(settlement.from_user_id),
                        to: settlementName(settlement.to_user_id),
                      })}
                    </AppText>
                    <AppText variant="caption" tone="secondary">
                      {new Date(`${settlement.date}T00:00:00`).toLocaleDateString(getLocale(), {
                        year: "numeric",
                        month: "short",
                        day: "numeric",
                      })}
                    </AppText>
                  </View>
                  <AppText variant="callout" weight="600">
                    {formatCurrency(settlement.amount)}
                  </AppText>
                  {settlement.created_by === userId ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("expenses.undoPaymentTitle")}
                      hitSlop={12}
                      onPress={() => confirmDeleteSettlement(settlement.id)}
                    >
                      <Ionicons name="trash-outline" size={17} color={colors.inkTertiary} />
                    </Pressable>
                  ) : null}
                </View>
              ))}
            </Card>
          ) : null}

          <View style={{ marginBottom: spacing.md }}>
            <Segmented
              options={[
                { value: "all", label: t("expenses.all") },
                { value: "unpaid", label: t("expenses.unpaid") },
                { value: "paid", label: t("expenses.paid") },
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
          ) : visibleExpenses.length === 0 ? (
            <EmptyState
              icon="wallet-outline"
              title={expenses.length === 0 ? t("expenses.emptyTitle") : t("expenses.emptyFiltered")}
              message={
                expenses.length === 0
                  ? t("expenses.emptyMessage")
                  : t("expenses.emptyFilteredMessage")
              }
              actionLabel={expenses.length === 0 ? t("expenses.emptyAction") : undefined}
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
                    accessibilityLabel={paid ? t("expenses.markUnpaid") : t("expenses.markPaid")}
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
                      {new Date(`${expense.date}T00:00:00`).toLocaleDateString(getLocale(), {
                        month: "short",
                        day: "numeric",
                      })}{" "}
                      · {expense.payer} · {categoryLabel(expense.category)}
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

      <Sheet
        visible={currencyOpen}
        onClose={() => setCurrencyOpen(false)}
        title={t("expenses.changeCurrency")}
        subtitle={t("expenses.currencyHint")}
      >
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          {CURRENCY_CODES.map((code) => (
            <Chip
              key={code}
              label={`${code} · ${CURRENCIES[code].symbol}`}
              selected={code === currency}
              onPress={() => handleCurrency(code)}
            />
          ))}
        </View>
      </Sheet>

      <Sheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={editing ? t("expenses.editTitle") : t("expenses.newTitle")}
        subtitle={resolvedChildName || undefined}
        footer={
          editing ? (
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Button label={t("common.delete")} variant="ghost" onPress={confirmDelete} style={{ flex: 1 }} />
              <Button
                label={t("common.save")}
                loading={saveExpense.isPending}
                onPress={handleSave}
                style={{ flex: 2 }}
              />
            </View>
          ) : (
            <Button label={t("expenses.add")} loading={saveExpense.isPending} onPress={handleSave} />
          )
        }
      >
        <Field
          label={t("expenses.description")}
          value={description}
          onChangeText={(value) => {
            setDescription(value);
            setFormError(null);
          }}
          placeholder={t("expenses.descriptionPlaceholder")}
          autoCapitalize="sentences"
          autoFocus={!editing}
        />

        <Field
          label={t("expenses.amountIn", { currency })}
          value={amount}
          onChangeText={(value) => {
            setAmount(value);
            setFormError(null);
          }}
          placeholder="0.00"
          keyboardType="decimal-pad"
          icon="cash-outline"
        />

        <DateField label={t("expenses.date")} value={date} onChange={setDate} maximumDate={new Date()} />

        <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
          {t("expenses.category")}
        </AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          {EXPENSE_CATEGORIES.map((option) => {
            const selected = category === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setCategory(option.value)}
                style={{
                  paddingHorizontal: spacing.md,
                  paddingVertical: 8,
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  borderColor: selected ? colors.primary : colors.line,
                  backgroundColor: selected ? colors.primarySoft : colors.surface,
                }}
              >
                <AppText variant="caption" tone={selected ? "primary" : "secondary"}>
                  {t(option.labelKey)}
                </AppText>
              </Pressable>
            );
          })}
        </View>

        <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
          {t("expenses.whoPaid")}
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
            placeholder={t("expenses.payerPlaceholder")}
            autoCapitalize="words"
            containerStyle={{ marginBottom: 0 }}
          />
        )}

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.sm,
            marginTop: spacing.lg,
          }}
        >
          <Button
            label={receiptUrl ? t("expenses.replaceReceipt") : t("expenses.attachReceipt")}
            variant="secondary"
            size="sm"
            icon="camera-outline"
            loading={uploadingReceipt}
            onPress={pickReceipt}
          />
          {receiptUrl ? (
            <>
              <Button
                label={t("expenses.view")}
                variant="ghost"
                size="sm"
                onPress={() => openReceipt(receiptUrl)}
              />
              <Button
                label={t("common.remove")}
                variant="ghost"
                size="sm"
                onPress={() => setReceiptUrl(null)}
              />
            </>
          ) : null}
        </View>

        {formError ? (
          <AppText variant="footnote" tone="danger" style={{ marginTop: spacing.md }}>
            {formError}
          </AppText>
        ) : null}
      </Sheet>

      <Sheet
        visible={recurringOpen}
        onClose={() => setRecurringOpen(false)}
        title={t("expenses.recurring")}
        subtitle={t("expenses.recurringSubtitle")}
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
              <View style={{ flex: 1 }}>
                <AppText variant="callout">{template.description}</AppText>
                <AppText variant="caption" tone="secondary">
                  {t("expenses.recurringLine", {
                    category: categoryLabel(template.category),
                    day: `${template.day_of_month}`,
                    amount: formatCurrency(template.amount),
                  })}
                </AppText>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("common.deleteItem", { name: template.description })}
                onPress={() =>
                  deleteRecurringExpense.mutate(template.id, {
                    onError: () =>
                      Alert.alert(t("common.deleteFailed"), t("common.tryAgain")),
                  })
                }
                hitSlop={8}
              >
                <Ionicons name="trash-outline" size={18} color={colors.danger} />
              </Pressable>
            </View>
          ))
        )}

        <AppText variant="label" tone="secondary" style={{ marginTop: spacing.lg, marginBottom: 6 }}>
          {t("expenses.recurringAddTitle")}
        </AppText>
        <Field
          label={t("expenses.recurringWhat")}
          value={recDescription}
          onChangeText={setRecDescription}
          placeholder={t("expenses.recurringPlaceholder")}
        />
        <View style={{ flexDirection: "row", gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <Field
              label={t("expenses.amount")}
              value={recAmount}
              onChangeText={setRecAmount}
              keyboardType="decimal-pad"
              placeholder="0.00"
            />
          </View>
          <View style={{ flex: 1 }}>
            <Field
              label={t("expenses.dayOfMonth")}
              value={recDay}
              onChangeText={setRecDay}
              keyboardType="number-pad"
              placeholder="1"
            />
          </View>
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          {EXPENSE_CATEGORIES.map((option) => {
            const selected = recCategory === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setRecCategory(option.value)}
                style={{
                  paddingHorizontal: spacing.md,
                  paddingVertical: 8,
                  borderRadius: radius.pill,
                  borderWidth: 1,
                  borderColor: selected ? colors.primary : colors.line,
                  backgroundColor: selected ? colors.primarySoft : colors.surface,
                }}
              >
                <AppText variant="caption" tone={selected ? "primary" : "secondary"}>
                  {t(option.labelKey)}
                </AppText>
              </Pressable>
            );
          })}
        </View>
        <Button
          label={t("expenses.recurringAdd")}
          variant="secondary"
          loading={saveRecurringExpense.isPending}
          onPress={saveRecurring}
          style={{ marginTop: spacing.lg }}
        />
      </Sheet>
    </View>
  );
}
