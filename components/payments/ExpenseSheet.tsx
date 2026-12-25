import { AppText, Button, Chip, DateField, Field, Sheet, showToast } from "@/components/ui";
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
import { ensurePhotoPermission } from "@/lib/photoPermission";
import { openReceipt, uploadReceipt } from "@/lib/receipts";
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
import * as ImagePicker from "expo-image-picker";
import React, { useState } from "react";
import { Alert, Image, View } from "react-native";
import { CostSplit } from "./CostSplit";

/**
 * A new cost for one or several children, or one that is there. Give it a new
 * `key` each time it is opened, so that it starts from the beginning.
 */
export function ExpenseSheet({
  visible,
  onClose,
  userId,
  childId,
  editing = null,
}: {
  visible: boolean;
  onClose: () => void;
  userId: string;
  /** Whose it is, or who is chosen from the start. */
  childId?: string;
  editing?: Expense | null;
}) {
  const { t } = useLanguage();
  const { radius, spacing } = useTheme();
  const { data: allChildren = [] } = useChildren(userId);
  const kidOf = useKidChildIds();
  // A child's own account does not add costs.
  const children = allChildren.filter((child) => !kidOf.includes(child.id));

  const [chosen, setChosen] = useState<string[]>(childId ? [childId] : []);
  const [description, setDescription] = useState(editing?.description ?? "");
  const [amount, setAmount] = useState(editing ? String(editing.amount) : "");
  const [date, setDate] = useState(() => editing?.date ?? formatLocalDateKey(new Date()));
  const [chosenPayer, setChosenPayer] = useState<string | null>(null);
  const [typedPayer, setTypedPayer] = useState(editing?.payer ?? "");
  const [chosenSplit, setChosenSplit] = useState<SplitChoice | null>(null);
  /** Where it is saved, or a photo on the phone until then. */
  const [receipt, setReceipt] = useState<{ path: string } | { uri: string } | null>(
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

  const parentsOf = useQueries({ queries: childIds.map((id) => childParentsQuery(id)) });
  const loading = parentsOf.some((query) => query.isLoading);
  // Only those who share all of the children can pay for, or share, the same cost.
  const parents = (parentsOf[0]?.data ?? []).filter((parent) =>
    parentsOf.every((query) => query.data?.some((other) => other.user_id === parent.user_id)),
  );
  const memberIds = parents.map((parent) => parent.user_id);
  const today = formatLocalDateKey(new Date());
  const people = parents
    .filter((parent) => canPay(parent, today))
    .map((parent) => ({ id: parent.user_id, name: getParentName(parent) }));
  const isPerson = (id: string | null) => people.some((person) => person.id === id);

  // One cost for several children is not what one of them has paid.
  const childPayer = about.length === 1 && !loading ? getChildPayer(about[0], parents, today) : null;
  const payers = childPayer ? [...people, childPayer] : people;
  const isPayer = (id: string | null) => payers.some((person) => person.id === id);

  // Whoever adds it is most often who paid, and only the payer can change it later.
  const payerId = isPayer(chosenPayer)
    ? chosenPayer
    : editing
      ? (findPayerId(editing, parents) ??
        (childPayer?.name === editing.payer.trim() ? childPayer.id : null))
      : isPerson(userId)
        ? userId
        : (people[0]?.id ?? null);
  const payer = payers.find((person) => person.id === payerId)?.name ?? typedPayer;

  const split: SplitChoice = chosenSplit?.sharers.every(isPerson)
    ? chosenSplit
    : editing
      ? getSplitChoice(withSharers(editing, parents), memberIds)
      : { sharers: getDefaultSharers(parents, today), parts: null };

  // Someone who shares another of the children would otherwise just be gone.
  const { data: guardians = {} } = useChildGuardians(children.map((child) => child.id));
  const others = new Map(
    Object.values(guardians)
      .flat()
      .filter((guardian) => !guardian.isKid && !memberIds.includes(guardian.userId))
      .map((guardian) => [guardian.userId, guardian.name]),
  );
  const notLinked =
    editing || loading || people.length === 0
      ? []
      : [...others].map(([id, name]) =>
          t("expenses.notLinked", {
            name,
            child: about
              .filter((child) => !guardians[child.id]?.some((guardian) => guardian.userId === id))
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
    if (parts.some((part) => part.amount <= 0)) return setError(t("expenses.needAmount"));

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
          receipt && "uri" in receipt ? uploadReceipt(id, receipt.uri) : (receipt?.path ?? null),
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
        expenses: rows.map((row, index) => ({ ...row, receipt_url: receipts[index] })),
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
          setError(t(isNotInstalled(cause) ? "expenses.shareNotReady" : "expenses.saveFailed")),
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
            onError: () => Alert.alert(t("common.deleteFailed"), t("common.tryAgain")),
          }),
      },
    ]);
  };

  const pickReceipt = async () => {
    if (!(await ensurePhotoPermission())) return;
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.6,
    });
    if (!result.canceled && result.assets[0]) setReceipt({ uri: result.assets[0].uri });
  };

  const saving = uploading || saveExpense.isPending;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t(editing ? "expenses.editTitle" : "expenses.newTitle")}
      subtitle={
        editing || children.length === 1 ? about.map(({ name }) => name.trim())[0] : undefined
      }
      footer={
        editing ? (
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
          <Button label={t("expenses.add")} loading={saving} onPress={() => void save()} />
        )
      }
    >
      {!editing && children.length > 1 ? (
        <View style={{ marginBottom: spacing.lg }}>
          <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
            {t("payments.child")}
          </AppText>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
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
            <AppText variant="caption" tone="secondary" style={{ marginTop: spacing.sm }}>
              {t(currency ? "expenses.splitByChild" : "payments.currenciesDiffer")}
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
        autoFocus={!editing && childIds.length > 0}
      />

      <Field
        label={currency ? t("expenses.amountIn", { currency }) : t("payments.amount")}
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
        <AppText variant="caption" tone="secondary" style={{ marginTop: spacing.sm }}>
          {notLinked.join("\n")}
        </AppText>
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
          label={t(receipt ? "expenses.replaceReceipt" : "expenses.attachReceipt")}
          variant="secondary"
          size="sm"
          icon="camera-outline"
          onPress={() => void pickReceipt()}
        />
        {receipt && "uri" in receipt ? (
          <Image
            source={{ uri: receipt.uri }}
            style={{ width: 40, height: 40, borderRadius: radius.sm }}
          />
        ) : null}
        {receipt && "path" in receipt ? (
          <Button
            label={t("expenses.view")}
            variant="ghost"
            size="sm"
            onPress={() => void openReceipt(receipt.path)}
          />
        ) : null}
        {receipt ? (
          <Button
            label={t("common.remove")}
            variant="ghost"
            size="sm"
            onPress={() => setReceipt(null)}
          />
        ) : null}
      </View>

      {error ? (
        <AppText variant="footnote" tone="danger" style={{ marginTop: spacing.md }}>
          {error}
        </AppText>
      ) : null}
    </Sheet>
  );
}
