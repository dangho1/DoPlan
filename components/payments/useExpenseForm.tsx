import {
  AppText,
  Button,
  Chip,
  DateField,
  Field,
  showToast,
} from "@/components/ui";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import {
  childParentsQuery,
  isNotInstalled,
  useDeleteExpense,
  useSaveExpense,
} from "@/hooks/queries/useExpenses";
import { useKidChildIds } from "@/hooks/queries/useKids";
import { findPayerId, getParentName } from "@/hooks/useChildBalances";
import { useTheme } from "@/hooks/useTheme";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { commonCurrency, DEFAULT_CURRENCY } from "@/lib/currency";
import { useLanguage } from "@/lib/i18n";
import { uploadReceipt } from "@/lib/receipts";
import {
  canPay,
  getChildPayer,
  getDefaultSharers,
  getSplitChoice,
  getSplitFields,
  parseAmount,
  scaleParts,
  withSharers,
  type SplitChoice,
} from "@/lib/settleUp";
import type { Expense } from "@/lib/types";
import { useQueries } from "@tanstack/react-query";
import React, { useState } from "react";
import { Alert, View } from "react-native";
import { CostSplit } from "./CostSplit";
import { ReceiptField, type Receipt } from "./ReceiptField";

/** A new cost for one or several children, or one that is there, for a sheet to show. */
export function useExpenseForm({
  onClose,
  userId,
  initialChildIds = [],
  initialDate,
  editing = null,
  autoFocus = false,
}: {
  onClose: () => void;
  userId: string;
  /** Whose it is, or who is chosen from the start. */
  initialChildIds?: string[];
  /** Today unless another day is given; a cost is never in the future. */
  initialDate?: string;
  editing?: Expense | null;
  autoFocus?: boolean;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const { data: allChildren = [] } = useChildren(userId);
  const kidOf = useKidChildIds();
  // A child's own account does not add costs.
  const children = allChildren.filter((child) => !kidOf.includes(child.id));

  const [chosen, setChosen] = useState<string[]>(initialChildIds);
  const [description, setDescription] = useState(editing?.description ?? "");
  const [amount, setAmount] = useState(editing ? String(editing.amount) : "");
  const firstDate = () => {
    const now = formatLocalDateKey(new Date());
    return (
      editing?.date ?? (initialDate && initialDate < now ? initialDate : now)
    );
  };
  const [date, setDate] = useState(firstDate);
  const [chosenPayer, setChosenPayer] = useState<string | null>(null);
  const [typedPayer, setTypedPayer] = useState(editing?.payer ?? "");
  const [chosenSplit, setChosenSplit] = useState<SplitChoice | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(
    editing?.receipt_url ? { path: editing.receipt_url } : null,
  );
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saveExpense = useSaveExpense();
  const deleteExpense = useDeleteExpense(editing?.child_id);

  // With one child there is nothing to choose.
  const childIds = editing
    ? [editing.child_id]
    : children.length === 1
      ? [children[0].id]
      : chosen;
  const about = allChildren.filter((child) => childIds.includes(child.id));
  const currency = commonCurrency(about);

  const parentsOf = useQueries({
    queries: childIds.map((id) => childParentsQuery(id)),
  });
  const loading = parentsOf.some((query) => query.isLoading);
  // Only those who share all of the children can pay for, or share, the same cost.
  const parents = (parentsOf[0]?.data ?? []).filter((parent) =>
    parentsOf.every((query) =>
      query.data?.some((other) => other.user_id === parent.user_id),
    ),
  );
  const memberIds = parents.map((parent) => parent.user_id);
  const today = formatLocalDateKey(new Date());
  const people = parents
    .filter((parent) => canPay(parent, today))
    .map((parent) => ({ id: parent.user_id, name: getParentName(parent) }));
  const isPerson = (id: string | null) =>
    people.some((person) => person.id === id);

  // One cost for several children is not what one of them has paid.
  const childPayer =
    about.length === 1 && !loading
      ? getChildPayer(about[0], parents, today)
      : null;
  const payers = childPayer ? [...people, childPayer] : people;
  const isPayer = (id: string | null) =>
    payers.some((person) => person.id === id);

  // Whoever adds it is most often who paid, and only the payer can change it later.
  const payerId = isPayer(chosenPayer)
    ? chosenPayer
    : editing
      ? (findPayerId(editing, parents) ??
        (childPayer?.name === editing.payer.trim() ? childPayer.id : null))
      : isPerson(userId)
        ? userId
        : (people[0]?.id ?? null);
  const payer =
    payers.find((person) => person.id === payerId)?.name ?? typedPayer;

  const split: SplitChoice = chosenSplit?.sharers.every(isPerson)
    ? chosenSplit
    : editing
      ? getSplitChoice(withSharers(editing, parents), memberIds)
      : { sharers: getDefaultSharers(parents, today), parts: null };

  // Someone who shares another of the children would otherwise just be gone.
  const { data: guardians = {} } = useChildGuardians(
    children.map((child) => child.id),
  );
  const others = new Map(
    Object.values(guardians)
      .flat()
      .filter(
        (guardian) => !guardian.isKid && !memberIds.includes(guardian.userId),
      )
      .map((guardian) => [guardian.userId, guardian.name]),
  );
  const notLinked =
    editing || loading || people.length === 0
      ? []
      : [...others].map(([id, name]) =>
          t("expenses.notLinked", {
            name,
            child: about
              .filter(
                (child) =>
                  !guardians[child.id]?.some(
                    (guardian) => guardian.userId === id,
                  ),
              )
              .map((child) => child.name.trim())
              .join(", "),
          }),
        );

  const choose = (ids: string[]) => {
    setChosen(ids);
    setError(null);
  };

  const save = async () => {
    if (childIds.length === 0) return setError(t("personal.chooseWho"));
    if (!description.trim()) return setError(t("expenses.needDescription"));
    const total = parseAmount(amount);
    if (!total) return setError(t("expenses.needAmount"));
    if (!date) return setError(t("expenses.needDate"));
    if (!payer.trim()) return setError(t("expenses.needPayer"));
    if (!currency && !editing) return setError(t("payments.currenciesDiffer"));
    // Not before it is known who shares each of them.
    if (loading) return;

    const parts = scaleParts(
      childIds.map((id) => ({ childId: id, amount: 1 })),
      total,
    );
    if (parts.some((part) => part.amount <= 0))
      return setError(t("expenses.needAmount"));

    const rows = [];
    for (const [index, part] of parts.entries()) {
      const shares = getSplitFields(
        split,
        total,
        userId,
        getDefaultSharers(parentsOf[index].data ?? [], date),
        editing,
      );
      if (!shares) return setError(t("expenses.needShares"));
      rows.push({
        child_id: part.childId,
        description: description.trim(),
        amount: part.amount,
        date,
        payer: payer.trim(),
        payer_user_id: payerId === childPayer?.id ? null : payerId,
        ...shares,
      });
    }

    setError(null);
    let receipts: (string | null)[];
    try {
      setUploading(true);
      // Each child has its own, as they need not be shared with the same people.
      receipts = await Promise.all(
        childIds.map((id) =>
          receipt && "uri" in receipt
            ? uploadReceipt(id, receipt.uri)
            : (receipt?.path ?? null),
        ),
      );
    } catch {
      Alert.alert(t("expenses.receiptFailed"), t("common.tryAgain"));
      return;
    } finally {
      setUploading(false);
    }

    saveExpense.mutate(
      {
        expenses: rows.map((row, index) => ({
          ...row,
          receipt_url: receipts[index],
        })),
        label: `${description.trim()} · ${total}`,
        userId,
        editingId: editing?.id,
      },
      {
        onSuccess: () => {
          if (!editing) showToast(t("expenses.added"));
          onClose();
        },
        onError: (cause) =>
          setError(
            t(
              isNotInstalled(cause)
                ? "expenses.shareNotReady"
                : "expenses.saveFailed",
            ),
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
            onSuccess: onClose,
            onError: () =>
              Alert.alert(t("common.deleteFailed"), t("common.tryAgain")),
          }),
      },
    ]);
  };

  const saving = uploading || saveExpense.isPending;

  /** Empty again, for a new cost in a sheet that stays. */
  const reset = () => {
    setChosen(initialChildIds);
    setDescription("");
    setAmount("");
    setDate(firstDate());
    setChosenPayer(null);
    setTypedPayer("");
    setChosenSplit(null);
    setReceipt(null);
    setError(null);
  };

  return {
    reset,
    title: t(editing ? "expenses.editTitle" : "expenses.newTitle"),
    subtitle:
      editing || children.length === 1
        ? about.map(({ name }) => name.trim())[0]
        : undefined,
    footer: editing ? (
      <View style={{ flexDirection: "row", gap: spacing.md }}>
        <Button
          label={t("common.delete")}
          variant="ghost"
          onPress={confirmDelete}
          style={{ flex: 1 }}
        />
        <Button
          label={t("common.save")}
          loading={saving}
          onPress={() => void save()}
          style={{ flex: 2 }}
        />
      </View>
    ) : (
      <Button
        label={t("expenses.add")}
        loading={saving}
        onPress={() => void save()}
      />
    ),
    body: (
      <>
        {!editing && children.length > 1 ? (
          <View style={{ marginBottom: spacing.sm }}>
            <AppText
              variant="label"
              tone="secondary"
              style={{ marginBottom: 4 }}
            >
              {t("payments.child")}
            </AppText>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: spacing.sm,
              }}
            >
              <Chip
                label={t("calendar.allChildren")}
                selected={children.every(({ id }) => childIds.includes(id))}
                onPress={() =>
                  choose(
                    children.every(({ id }) => childIds.includes(id))
                      ? []
                      : children.map(({ id }) => id),
                  )
                }
              />
              {children.map(({ id, name }) => (
                <Chip
                  key={id}
                  label={name.trim()}
                  selected={childIds.includes(id)}
                  onPress={() =>
                    choose(
                      childIds.includes(id)
                        ? childIds.filter((other) => other !== id)
                        : [...childIds, id],
                    )
                  }
                />
              ))}
            </View>
            {childIds.length > 1 ? (
              <AppText
                variant="caption"
                tone="secondary"
                style={{ marginTop: spacing.sm }}
              >
                {t(
                  currency
                    ? "expenses.splitByChild"
                    : "payments.currenciesDiffer",
                )}
              </AppText>
            ) : null}
          </View>
        ) : null}

        <Field
          label={t("expenses.description")}
          value={description}
          onChangeText={(value) => {
            setDescription(value);
            setError(null);
          }}
          placeholder={t("expenses.descriptionPlaceholder")}
          autoCapitalize="sentences"
          // Not on top of the children, when one has to be chosen first.
          autoFocus={autoFocus && !editing && childIds.length > 0}
        />

        <Field
          label={
            currency
              ? t("expenses.amountIn", { currency })
              : t("payments.amount")
          }
          value={amount}
          onChangeText={(value) => {
            setAmount(value);
            setError(null);
          }}
          placeholder="0.00"
          keyboardType="decimal-pad"
          icon="cash-outline"
        />

        <DateField
          label={t("expenses.date")}
          value={date}
          onChange={setDate}
          maximumDate={new Date()}
        />

        {people.length > 0 ? (
          <CostSplit
            people={people}
            userId={userId}
            childPayer={childPayer}
            payerLabel={t("expenses.whoPaid")}
            payerId={payerId}
            onPayer={(id) => {
              setChosenPayer(id);
              setError(null);
            }}
            value={split}
            onChange={(value) => {
              setChosenSplit(value);
              setError(null);
            }}
            amount={parseAmount(amount)}
            currency={currency ?? DEFAULT_CURRENCY}
          />
        ) : childIds.length > 0 && !loading ? (
          <Field
            label={t("expenses.whoPaid")}
            value={typedPayer}
            onChangeText={setTypedPayer}
            placeholder={t("expenses.payerPlaceholder")}
            autoCapitalize="words"
            containerStyle={{ marginBottom: 0 }}
          />
        ) : null}

        {notLinked.length > 0 ? (
          <AppText
            variant="caption"
            tone="secondary"
            style={{ marginTop: spacing.sm }}
          >
            {notLinked.join("\n")}
          </AppText>
        ) : null}

        <View style={{ marginTop: spacing.lg }}>
          <ReceiptField value={receipt} onChange={setReceipt} />
        </View>

        {error ? (
          <AppText
            variant="footnote"
            tone="danger"
            style={{ marginTop: spacing.md }}
          >
            {error}
          </AppText>
        ) : null}
      </>
    ),
  };
}
