import { WaitingRows } from "@/components/WaitingRows";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { getLocale, translate, useLanguage } from "@/lib/i18n";
import {
  COMMON_INTERVALS,
  getInterval,
  getNextDue,
  INTERVAL_UNITS,
  sameInterval,
  type Interval,
} from "@/lib/recurringExpenses";
import { useTheme } from "@/hooks/useTheme";
import { useChild, useChildren } from "@/hooks/queries/useChildren";
import {
  isNotInstalled,
  useDeleteExpense,
  useDeleteRecurringExpense,
  useDeleteSettlement,
  useExpenses,
  useMaterialiseRecurringExpenses,
  useRecordSettlement,
  useRecurringExpenses,
  useSaveExpense,
  useSaveRecurringExpense,
  useToggleExpensePaid,
  useUpdateCurrency,
} from "@/hooks/queries/useExpenses";
import {
  DEFAULT_CURRENCY,
  formatMoney,
  isCurrencyCode,
  type CurrencyCode,
} from "@/lib/currency";
import { getRegion } from "@/lib/region";
import {
  getOthersShare,
  getRemainder,
  getShares,
  getExpenseOwner,
  getOpenPayments,
  getPaymentChildren,
  getPaymentStatus,
  getRest,
  isExpenseSettled,
  parseAmount,
  type Debt,
} from "@/lib/settleUp";
import { payWithSwish } from "@/lib/payWithSwish";
import { swishNumber } from "@/lib/swish";
import { CurrencySheet } from "@/components/payments/CurrencySheet";
import { PaymentActions } from "@/components/payments/PaymentActions";
import { PaymentRequestSheet } from "@/components/payments/PaymentRequestSheet";
import { SwishNumberSheet } from "@/components/payments/SwishNumberSheet";
import { findPayerId, getParentName, useChildBalances } from "@/hooks/useChildBalances";
import type { Expense } from "@/lib/types";
import { supabase } from "@/lib/supabase";
import { useSubscription } from "@/lib/subscription";
import { ProUpsellCard } from "@/components/billing/ProUpsellCard";
import { Ionicons } from "@expo/vector-icons";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useLocalSearchParams, useRouter } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { ensurePhotoPermission } from "@/lib/photoPermission";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Button,
  Card,
  Chip,
  DateField,
  formatDateInput,
  parseDateInput,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  ScreenHeader,
  Section,
  Segmented,
  Sheet,
  SkeletonRow,
  showToast,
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
  const {
    parents,
    payments: settlementsHistory,
    balances,
    debts,
  } = useChildBalances(resolvedChildId);
  const memberIds = parents.map((parent) => parent.user_id);
  const { data: child } = useChild(resolvedChildId);
  const saveExpense = useSaveExpense(resolvedChildId);
  const { data: recurringExpenses = [] } = useRecurringExpenses(resolvedChildId);
  const saveRecurringExpense = useSaveRecurringExpense(resolvedChildId);
  const deleteRecurringExpense = useDeleteRecurringExpense(resolvedChildId);
  const materialiseRecurring = useMaterialiseRecurringExpenses(resolvedChildId);
  const recordSettlement = useRecordSettlement(resolvedChildId);
  const deleteSettlement = useDeleteSettlement(resolvedChildId);
  const deleteExpense = useDeleteExpense(resolvedChildId);
  const toggleExpensePaid = useToggleExpensePaid(resolvedChildId);
  const { data: allChildren = [] } = useChildren(userId);
  const updateChildCurrency = useUpdateCurrency();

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
  const [sharers, setSharers] = useState<readonly string[]>([]);
  /** What each of them pays, or null when they split it equally. */
  const [parts, setParts] = useState<Record<string, string> | null>(null);
  const [requestFor, setRequestFor] = useState<Debt | null>(null);
  const [swishDebt, setSwishDebt] = useState<Debt | null>(null);
  const [category, setCategory] = useState<string>("other");
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [recDescription, setRecDescription] = useState("");
  const [recAmount, setRecAmount] = useState("");
  const [recStart, setRecStart] = useState(() => formatDateInput(new Date()));
  const [recInterval, setRecInterval] = useState<Interval>({ unit: "month", count: 1 });
  /** Text while it is typed; null for one of the usual intervals. */
  const [recCount, setRecCount] = useState<string | null>(null);
  const [recPayerId, setRecPayerId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const parentNames = parents.map((parent) => getParentName(parent));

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
        ? expenses.filter(isPaid)
        : paidFilter === "unpaid"
          ? expenses.filter((expense) => !isPaid(expense))
          : expenses;
    return [...list].sort((a, b) => (a.date < b.date ? 1 : -1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expenses, paidFilter, parents]);

  const formatCurrency = (value: number) => formatMoney(value, currency, getLocale());

  const periodTotal = filteredByPeriod.reduce((total, expense) => total + expense.amount, 0);
  const unpaidTotal = expenses
    .filter((expense) => !isPaid(expense))
    .reduce((total, expense) => total + expense.amount, 0);

  /** What this user stands for of what is not settled yet. */
  const myPart = expenses.reduce((total, expense) => {
    const payerId = getPayerId(expense);
    const mine = getShares(expense, memberIds).find(({ id }) => id === userId);
    if (!payerId || !mine || isExpenseSettled(expense, payerId)) return total;
    return total + expense.amount * mine.part;
  }, 0);

  // Swish is Swedish: it only shows for kronor, to someone who can have it.
  const inSweden = getRegion() === "SE";
  const getSwishNumber = (debt: Debt) =>
    swishNumber(
      parents.find((parent) => parent.user_id === debt.to.userId)?.phone_number,
      inSweden,
    );
  const canSwish = (debt: Debt) =>
    currency === "SEK" && (inSweden || getSwishNumber(debt) !== null);

  const openAdd = () => {
    if (!ensurePro()) return;
    setEditing(null);
    setDescription("");
    setAmount("");
    setDate(new Date().toISOString().split("T")[0]);
    // Whoever adds it is most often who paid, and only the payer can change it later.
    const me = parents.find((parent) => parent.user_id === userId) ?? parents[0];
    setPayer(me ? getParentName(me) : "");
    setPayerUserId(me?.user_id ?? null);
    setSharers(memberIds);
    setParts(null);
    setCategory("other");
    setReceiptUrl(null);
    setFormError(null);
    setSheetOpen(true);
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
    if (!ensurePro() || !ensureMine(expense)) return;
    setEditing(expense);
    setDescription(expense.description);
    setAmount(expense.amount.toString());
    setDate(expense.date);
    setPayer(expense.payer);
    setCategory(expense.category ?? "other");
    setReceiptUrl(expense.receipt_url);
    const shares = getShares(expense, memberIds);
    setSharers(shares.map(({ id }) => id));
    setParts(
      expense.share_weights
        ? Object.fromEntries(
            shares.map(({ id, part }) => [id, String(Math.round(expense.amount * part * 100) / 100)]),
          )
        : null,
    );
    setPayerUserId(getPayerId(expense));
    setFormError(null);
    setSheetOpen(true);
  };

  // The others say what they pay, and the last one stands for the rest.
  const lastSharer = sharers.includes(userId ?? "") ? userId : sharers[0];
  const uneven = parts !== null && sharers.length > 1;
  const remainder = uneven
    ? getRemainder(
        parseAmount(amount) ?? 0,
        sharers
          .filter((id) => id !== lastSharer)
          .map((id) => (parts[id]?.trim() === "0" ? 0 : parseAmount(parts[id] ?? ""))),
      )
    : null;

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
    const sharedByAll = memberIds.every((id) => sharers.includes(id));
    if (uneven && remainder === null) {
      setFormError(t("expenses.needShares"));
      return;
    }
    const weights = uneven
      ? Object.fromEntries(
          sharers
            .map((id) => [id, id === lastSharer ? (remainder ?? 0) : (parseAmount(parts[id]) ?? 0)] as const)
            .filter(([, value]) => value > 0),
        )
      : null;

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
          // Everyone is the same as nobody chosen, also for whoever joins later.
          ...(weights
            ? { shared_with: Object.keys(weights), share_weights: weights }
            : editing?.share_weights
              ? { share_weights: null }
              : {}),
          ...(weights
            ? {}
            : sharedByAll
            ? editing?.shared_with
              ? { shared_with: null }
              : {}
            : { shared_with: [...sharers] }),
        },
        userId,
        editingId: editing?.id,
      },
      {
        onSuccess: () => {
          setSheetOpen(false);
        },
        onError: (error) =>
          setFormError(
            t(isNotInstalled(error) ? "expenses.shareNotReady" : "expenses.saveFailed"),
          ),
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

  const confirmPaid = (expense: Expense) => {
    if (!userId || !ensureMine(expense)) return;
    const paid = isPaid(expense);
    const save = () =>
      toggleExpensePaid.mutate(
        { expenseId: expense.id, paid: !paid, userId },
        { onError: () => Alert.alert(t("common.saveFailed"), t("common.tryAgain")) },
      );
    // Someone outside the app paid: nobody owes anybody anything.
    if (getPayerId(expense) !== userId) return save();
    const share = getOthersShare({ ...expense, payerId: userId }, memberIds);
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
      {
        onSuccess: () => {
          if (to.userId !== userId) showToast(t("payments.asked", { name: to.name.trim() }));
        },
        onError: () => Alert.alert(t("expenses.recordFailed"), t("common.tryAgain")),
      },
    );
  };

  const confirmSettlement = (debt: Debt) => {
    if (!ensurePro()) return;
    const got = debt.to.userId === userId;
    const values = {
      name: (got ? debt.from : debt.to).name.trim(),
      amount: formatCurrency(debt.amount),
    };
    Alert.alert(
      t(got ? "payments.gotTitle" : "payments.sentTitle", values),
      t(got ? "payments.gotBody" : "payments.sentBody", values),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t(got ? "payments.gotYes" : "payments.sentYes"), onPress: () => recordDebt(debt) },
      ],
    );
  };

  const openSwish = (debt: Debt, number: string) =>
    void payWithSwish(
      {
        number,
        amount: debt.amount,
        message: `DoPlan ${resolvedChildName.trim()}`,
        name: debt.to.name,
        sum: formatCurrency(debt.amount),
      },
      () => recordDebt(debt),
    );

  const startSwish = (debt: Debt) => {
    if (!ensurePro()) return;
    const number = getSwishNumber(debt);
    if (number) openSwish(debt, number);
    else setSwishDebt(debt);
  };

  /** "Andy pays all of it", or nothing when everyone splits it. */
  const shareText = (expense: Expense) => {
    const people = getShares(expense, memberIds);
    if (people.length === 1) return t("expenses.shareWhole", { name: settlementName(people[0].id) });
    if (expense.share_weights) {
      return people
        .map(({ id, part }) => `${settlementName(id)} ${formatCurrency(expense.amount * part)}`)
        .join(", ");
    }
    return people.length === memberIds.length
      ? null
      : t("expenses.shareOf", { names: people.map(({ id }) => settlementName(id)).join(", ") });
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

  const recPayer =
    parents.find((parent) => parent.user_id === (recPayerId ?? userId)) ?? parents[0];

  const intervalText = ({ unit, count }: Interval) =>
    count === 1
      ? t(`expenses.every.${unit}`)
      : unit === "week" && count === 2
        ? t("expenses.everyOtherWeek")
        : t(`expenses.everyMany.${unit}`, { count: String(count) });

  const recurringText = (template: (typeof recurringExpenses)[number]) => {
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
    const count = recCount === null ? recInterval.count : Number(recCount);
    if (!Number.isInteger(count) || count < 1 || count > 99) {
      Alert.alert(t("expenses.howOften"), t("expenses.checkInterval"));
      return;
    }
    if (!userId) return;

    saveRecurringExpense.mutate(
      {
        template: {
          description: recDescription.trim(),
          amount,
          payer: recPayer ? getParentName(recPayer) : t("child.guardian"),
          payer_user_id: recPayer?.user_id ?? null,
          day_of_month: Math.min(Number(recStart.slice(8)), 28),
          start_date: recStart,
          interval_unit: recInterval.unit,
          interval_count: count,
        },
        userId,
      },
      {
        onSuccess: () => {
          setRecDescription("");
          setRecAmount("");
          setRecStart(formatDateInput(new Date()));
          setRecInterval({ unit: "month", count: 1 });
          setRecCount(null);
          // The first time may already be here.
          materialisedRef.current = false;
        },
        onError: (error) =>
          Alert.alert(
            t("common.saveFailed"),
            t(isNotInstalled(error) ? "expenses.intervalNotReady" : "common.tryAgain"),
          ),
      },
    );
  };

  const settlementName = (id: string) => {
    const parent = parents.find((entry) => entry.user_id === id);
    return parent ? getParentName(parent) : t("child.guardian");
  };

  /** The names, when a payment is about more children than this one. */
  const severalChildren = (payment: (typeof settlementsHistory)[number]) => {
    const ids = getPaymentChildren(payment);
    if (ids.length < 2) return "";
    return allChildren
      .filter(({ id }) => ids.includes(id))
      .map(({ name }) => name.trim())
      .join(", ");
  };

  const paidHistory = settlementsHistory.filter((payment) =>
    ["pending", "confirmed", "declined"].includes(getPaymentStatus(payment)),
  );

  const handleCurrency = (code: CurrencyCode) => {
    setCurrencyOpen(false);
    if (code === currency) return;
    if (!resolvedChildId) return;
    updateChildCurrency.mutate({ childIds: [resolvedChildId], currency: code }, {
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
                  {debts.length === 0 ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                      <AppText variant="callout" tone="primary">
                        {t("expenses.allSettled")}
                      </AppText>
                    </View>
                  ) : (
                    debts.map((debt) => {
                      const open = getOpenPayments(settlementsHistory, debt);
                      const rest = getRest(debt, open);
                      const iOwe = debt.from.userId === userId;
                      const mine = iOwe || debt.to.userId === userId;
                      const other = iOwe ? debt.to.name : debt.from.name;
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
                          </View>
                          {open.map((payment) => {
                            const amount = formatCurrency(payment.amount);
                            const requested = getPaymentStatus(payment) === "requested";
                            return (
                              <View key={payment.id} style={{ gap: spacing.sm }}>
                                <AppText variant="footnote" tone="secondary">
                                  {[
                                    requested
                                      ? t(iOwe ? "payments.asksAmount" : "payments.waitingPay", {
                                          name: iOwe ? debt.to.name : debt.from.name,
                                          amount,
                                        })
                                      : debt.to.userId === userId
                                        ? `${t("payments.gotTitle")} ${amount}`
                                        : t("payments.waitingFor", { name: debt.to.name, amount }),
                                    payment.note,
                                    severalChildren(payment),
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </AppText>
                                <PaymentActions
                                  payment={payment}
                                  userId={userId}
                                  currency={currency}
                                  otherName={other}
                                />
                              </View>
                            );
                          })}
                          {mine && rest.amount > 0 ? (
                            <View style={{ flexDirection: "row", gap: spacing.sm }}>
                              <Button
                                label={t(iOwe ? "payments.havePaid" : "payments.received")}
                                size="sm"
                                variant="secondary"
                                style={{ flex: 1 }}
                                onPress={() => confirmSettlement(rest)}
                              />
                              {!iOwe ? (
                                <Button
                                  label={t("payments.request")}
                                  size="sm"
                                  style={{ flex: 1 }}
                                  onPress={() => {
                                    if (ensurePro()) setRequestFor(rest);
                                  }}
                                />
                              ) : canSwish(debt) ? (
                                <Button
                                  label={t("expenses.swish")}
                                  size="sm"
                                  style={{ flex: 1 }}
                                  onPress={() => startSwish(rest)}
                                />
                              ) : null}
                            </View>
                          ) : null}
                        </View>
                      );
                    })
                  )}
                  {inSweden && currency !== "SEK" && debts.length > 0 ? (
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

          {paidHistory.length > 0 ? (
            <Card style={{ marginBottom: spacing.lg }}>
              <AppText variant="subhead">{t("expenses.settledUp")}</AppText>
              {paidHistory.slice(0, 5).map((settlement) => {
                const status = getPaymentStatus(settlement);
                // Once confirmed, only who paid can take it back.
                const remover =
                  status === "confirmed" ? settlement.from_user_id : settlement.created_by;
                return (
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
                      {status === "confirmed" ? "" : ` · ${t(`payments.${status}`)}`}
                      {severalChildren(settlement) ? ` · ${severalChildren(settlement)}` : ""}
                    </AppText>
                  </View>
                  <AppText variant="callout" weight="600">
                    {formatCurrency(settlement.amount)}
                  </AppText>
                  {remover === userId ? (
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
                );
              })}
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
              const paid = isPaid(expense);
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
                      · {[
                        expense.payer,
                        shareText(expense) ??
                          (expense.category === "other" ? null : categoryLabel(expense.category)),
                      ]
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

      {requestFor && userId ? (
        <PaymentRequestSheet
          visible
          onClose={() => setRequestFor(null)}
          userId={userId}
          people={[requestFor.from]}
          debtFor={resolvedChildId}
        />
      ) : null}
      {swishDebt ? (
        <SwishNumberSheet
          visible
          onClose={() => setSwishDebt(null)}
          name={swishDebt.to.name}
          sum={formatCurrency(swishDebt.amount)}
          onPay={(number) => openSwish(swishDebt, number)}
        />
      ) : null}

      <CurrencySheet
        visible={currencyOpen}
        onClose={() => setCurrencyOpen(false)}
        value={currency}
        onChange={handleCurrency}
      />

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

        <AppText
          variant="label"
          tone="secondary"
          style={{ marginTop: spacing.lg, marginBottom: 6 }}
        >
          {t("expenses.whoPaid")}
        </AppText>
        {parentNames.length > 0 ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
            {parents.map((parent) => {
              const name = getParentName(parent);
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

        {parents.length > 1 ? (
          <>
            <AppText
              variant="label"
              tone="secondary"
              style={{ marginTop: spacing.lg, marginBottom: 6 }}
            >
              {t("expenses.whoShares")}
            </AppText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
              {parents.map((parent) => {
                const selected = sharers.includes(parent.user_id);
                return (
                  <Chip
                    key={parent.user_id}
                    label={getParentName(parent)}
                    selected={selected}
                    onPress={() => {
                      setFormError(null);
                      // Someone always has to stand for it.
                      if (selected && sharers.length === 1) return;
                      setSharers(
                        selected
                          ? sharers.filter((id) => id !== parent.user_id)
                          : [...sharers, parent.user_id],
                      );
                    }}
                  />
                );
              })}
            </View>
            <View style={{ flexDirection: "row", gap: spacing.md, marginTop: spacing.sm }}>
              <AppText variant="footnote" tone="secondary" style={{ flex: 1 }}>
                {sharers.length === 1
                  ? t("expenses.shareWhole", { name: settlementName(sharers[0]) })
                  : uneven || !parseAmount(amount)
                    ? t(uneven ? "expenses.shareUneven" : "expenses.shareEqual")
                    : t("expenses.shareEach", {
                        amount: formatCurrency((parseAmount(amount) ?? 0) / sharers.length),
                      })}
              </AppText>
              {sharers.length > 1 ? (
                <AppText
                  variant="footnote"
                  weight="600"
                  tone="primary"
                  accessibilityRole="button"
                  onPress={() => {
                    setParts(parts ? null : {});
                    setFormError(null);
                  }}
                >
                  {t(uneven ? "expenses.splitEqually" : "expenses.splitUnevenly")}
                </AppText>
              ) : null}
            </View>
            {uneven ? (
              <View style={{ marginTop: spacing.md }}>
                {sharers
                  .filter((id) => id !== lastSharer)
                  .map((id) => (
                    <Field
                      key={id}
                      label={`${t("payments.pays", { name: settlementName(id) })} (${currency})`}
                      value={parts[id] ?? ""}
                      onChangeText={(value) => {
                        setParts({ ...parts, [id]: value });
                        setFormError(null);
                      }}
                      placeholder="0"
                      keyboardType="decimal-pad"
                      containerStyle={{ marginBottom: spacing.sm }}
                    />
                  ))}
                {remainder !== null && lastSharer ? (
                  <AppText variant="footnote" tone="secondary">
                    {t("expenses.paysRest", {
                      name: settlementName(lastSharer),
                      amount: formatCurrency(remainder),
                    })}
                  </AppText>
                ) : null}
              </View>
            ) : null}
          </>
        ) : null}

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
                  {recurringText(template)}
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
            <DateField
              label={t("expenses.firstTime")}
              value={recStart}
              onChange={setRecStart}
              short
            />
          </View>
        </View>
        <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
          {t("expenses.howOften")}
        </AppText>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
          {COMMON_INTERVALS.map((interval) => (
            <Chip
              key={`${interval.unit}-${interval.count}`}
              label={intervalText(interval)}
              selected={recCount === null && sameInterval(interval, recInterval)}
              onPress={() => {
                setRecInterval(interval);
                setRecCount(null);
              }}
            />
          ))}
          <Chip
            label={t("payments.other")}
            selected={recCount !== null}
            onPress={() => setRecCount(recCount ?? String(Math.max(2, recInterval.count)))}
          />
        </View>
        {recCount !== null ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.sm,
              marginTop: spacing.md,
            }}
          >
            <AppText variant="callout">{t("expenses.everyNth")}</AppText>
            <View style={{ width: 64 }}>
              <Field
                accessibilityLabel={t("expenses.howOften")}
                value={recCount}
                onChangeText={setRecCount}
                keyboardType="number-pad"
                maxLength={2}
                selectTextOnFocus
                containerStyle={{ marginBottom: 0 }}
              />
            </View>
            {t("expenses.everyNthEnd") ? (
              <AppText variant="callout">{t("expenses.everyNthEnd")}</AppText>
            ) : null}
            <View style={{ flex: 1 }}>
              <Segmented
                value={recInterval.unit}
                onChange={(unit) => setRecInterval({ ...recInterval, unit })}
                options={INTERVAL_UNITS.map((unit) => ({
                  value: unit,
                  label: t(`expenses.unit.${unit}`),
                }))}
              />
            </View>
          </View>
        ) : null}
        {parents.length > 1 ? (
          <>
            <AppText
              variant="label"
              tone="secondary"
              style={{ marginTop: spacing.lg, marginBottom: 6 }}
            >
              {t("expenses.whoPays")}
            </AppText>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
              {parents.map((parent) => (
                <Chip
                  key={parent.user_id}
                  label={getParentName(parent)}
                  selected={parent.user_id === recPayer?.user_id}
                  onPress={() => setRecPayerId(parent.user_id)}
                />
              ))}
            </View>
          </>
        ) : null}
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
