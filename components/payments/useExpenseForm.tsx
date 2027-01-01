import { alertFailed, alertNotSaved } from "@/lib/alertNotSaved";
import { AppText, Button, Chip, DateField, Field, Segmented, showToast } from "@/components/ui";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import {
  childParentsQuery,
  isNotInstalled,
  useCanAskOutside,
  useExpenses,
  useSaveExpense,
  useSaveRecurringExpense,
  type RecurringExpense,
} from "@/hooks/queries/useExpenses";
import { useKidChildIds } from "@/hooks/queries/useKids";
import { useSharedCosts } from "@/hooks/queries/useSharedCosts";
import { useUserProfile } from "@/hooks/queries/useUserProfile";
import { findPayerId, getParentName, getReasons, useChildBalances } from "@/hooks/useChildBalances";
import { useCurrentUser } from "@/hooks/useCurrentUser";
import { useEnsurePro } from "@/hooks/useEnsurePro";
import { useSendRequest } from "@/hooks/useSendRequest";
import { useTheme } from "@/hooks/useTheme";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { getCountry } from "@/lib/country";
import { commonCurrency, currencyForRegion, formatMoney } from "@/lib/currency";
import { describeReasons } from "@/lib/familyExpenses";
import { getLocale, useLanguage } from "@/lib/i18n";
import { readHousehold } from "@/lib/household";
import { isOffline } from "@/lib/network";
import { isConnectionError } from "@/lib/outbox";
import { usesSwish } from "@/lib/paymentMethod";
import { uploadReceipt } from "@/lib/receipts";
import { getInterval, type Interval } from "@/lib/recurringExpenses";
import {
  canPay,
  getChildPayer,
  getDefaultSharers,
  getOpenPayments,
  getRest,
  getSplit,
  getSplitChoice,
  getSplitFields,
  parseAmount,
  scaleParts,
  splitRequest,
  withSharers,
  type SplitChoice,
} from "@/lib/settleUp";
import { getFirstSharers, isSharedCosts, sharedCostCurrency } from "@/lib/sharedCosts";
import type { Expense } from "@/lib/types";
import { beforeChange, removeWithUndo, undoAdded } from "@/lib/undoable";
import { useQueries } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Alert, View } from "react-native";
import { CostSplit } from "./CostSplit";
import { ReceiptField, type Receipt } from "./ReceiptField";
import { RepeatField } from "./RepeatField";

type Person = { id: string; name: string };
/** Something to split, or what is owed already. */
type Kind = "cost" | "debt";

/** Where the form is, when it is in a chat: what others owe you is asked for there. */
export type ChatForm = {
  conversationId: string | undefined;
  /** Everyone else in it. */
  people: { userId: string; name: string }[];
  /** Sends a receipt as a picture, when there is no expense to save it on. */
  onSendPhoto: (uri: string) => void;
};

/**
 * The one form for money: a cost or a debt, once or again and again, for
 * a sheet to show. It has the same choices in the same order wherever it is.
 */
export function useExpenseForm({
  onClose,
  onLeave,
  userId,
  initialChildIds = [],
  initialDate,
  editing = null,
  editingRecurring = null,
  repeating = false,
  autoFocus = false,
  chat,
}: {
  onClose: () => void;
  /** Closes what this is on top of too, before going to another page. */
  onLeave?: () => void;
  userId: string;
  /** Whose it is, or who is chosen from the start. */
  initialChildIds?: string[];
  /** Today unless another day is given; a cost is never in the future. */
  initialDate?: string;
  editing?: Expense | null;
  editingRecurring?: RecurringExpense | null;
  /** Opened to add something that comes again. */
  repeating?: boolean;
  autoFocus?: boolean;
  chat?: ChatForm;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const router = useRouter();
  const ensurePro = useEnsurePro();
  const leave = () => {
    onClose();
    onLeave?.();
  };
  const { data: allChildren = [] } = useChildren(userId);
  const { data: profile } = useUserProfile(userId);
  const kidOf = useKidChildIds();
  // A child's own account does not add costs, but can ask for money in a chat.
  const children = allChildren.filter((child) => chat || !kidOf.includes(child.id));
  const saved = editing ?? editingRecurring;
  // Rent, food and the like. In a chat it is only a request when no child is chosen.
  const { canShareCosts, newGroup } = useSharedCosts(userId);
  const offersShared = !chat && !saved && canShareCosts && kidOf.length === 0;

  const firstDate = () => {
    const now = formatLocalDateKey(new Date());
    return (
      editing?.date ??
      editingRecurring?.start_date ??
      (initialDate && (initialDate < now || repeating) ? initialDate : now)
    );
  };
  const firstRepeat = (): Interval | null =>
    editingRecurring
      ? getInterval(editingRecurring)
      : repeating
        ? { unit: "month", count: 1 }
        : null;

  const [chosen, setChosen] = useState<string[] | null>(null);
  const [chosenKind, setChosenKind] = useState<Kind>("cost");
  const [description, setDescription] = useState(saved?.description ?? "");
  const [amount, setAmount] = useState(saved ? String(saved.amount) : "");
  const [date, setDate] = useState(firstDate);
  const [repeat, setRepeat] = useState<Interval | null>(firstRepeat);
  const [chosenPayer, setChosenPayer] = useState<string | null>(null);
  const [typedPayer, setTypedPayer] = useState(saved?.payer ?? "");
  const [chosenSplit, setChosenSplit] = useState<SplitChoice | null>(null);
  const [receipt, setReceipt] = useState<Receipt | null>(
    editing?.receipt_url ? { path: editing.receipt_url } : null,
  );
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saveExpense = useSaveExpense();
  const saveRecurring = useSaveRecurringExpense();
  const { send, sending } = useSendRequest(userId);

  const { data: guardians = {} } = useChildGuardians(children.map((child) => child.id));
  const isMemberOf = (childId: string, id: string) =>
    id === userId || !!guardians[childId]?.some((guardian) => guardian.userId === id);

  // Most of what is paid in a chat is about a child, so the first one that everyone
  // there shares is chosen. Otherwise only an only child is: one of several is easily missed.
  const firstChild = chat
    ? children.find(({ id }) => chat.people.every((person) => isMemberOf(id, person.userId)))
    : children.length === 1
      ? children[0]
      : children.length === 0 && offersShared
        ? newGroup
        : undefined;
  const childIds = saved
    ? [saved.child_id]
    : (chosen ?? (initialChildIds.length > 0 ? initialChildIds : firstChild ? [firstChild.id] : []));
  const sharedId = childIds.find(isSharedCosts);
  const isShared = !!sharedId;
  const about = isShared
    ? [{ ...newGroup, id: sharedId, currency: sharedCostCurrency(sharedId) }]
    : allChildren.filter((child) => childIds.includes(child.id));
  const childNames = about.map((child) => child.name.trim()).join(", ");
  const common = commonCurrency(about.length > 0 ? about : children);
  const currency = common ?? currencyForRegion(getCountry());
  const differ = about.length > 0 && !common;
  const money = (value: number) => formatMoney(value, currency, getLocale());

  // Before a child is chosen: those who share them all, so that who paid is there
  // from the start and the form does not jump.
  const parentsOf = useQueries({
    queries: (childIds.length > 0 || chat ? childIds : children.map(({ id }) => id)).map((id) =>
      childParentsQuery(id),
    ),
  });
  const loading = parentsOf.some((query) => query.isLoading);
  // Only those who share all of the children can pay for, or share, the same cost.
  const parents = (parentsOf[0]?.data ?? []).filter((parent) =>
    parentsOf.every((query) => query.data?.some((other) => other.user_id === parent.user_id)),
  );
  const memberIds = parents.map((parent) => parent.user_id);
  const today = formatLocalDateKey(new Date());
  const me = parents.find((parent) => parent.user_id === userId);
  // Whoever is no longer a friend stays in what they are in already.
  const isInSaved = (id: string) =>
    !!saved && (saved.payer_user_id === id || !!saved.shared_with?.includes(id));
  const people: Person[] = chat
    ? [
        { id: userId, name: me ? getParentName(me) : (profile?.display_name ?? "") },
        ...chat.people.map((person) => ({ id: person.userId, name: person.name })),
      ]
    : parents
        .filter((parent) => canPay(parent, today) && (!parent.isFormer || isInSaved(parent.user_id)))
        .map((parent) => ({ id: parent.user_id, name: getParentName(parent) }));
  const isPerson = (id: string | null) => people.some((person) => person.id === id);
  const nameOf = (id: string) => people.find((person) => person.id === id)?.name ?? "";

  // One cost for several children is not what one of them has paid.
  const childPayer =
    !chat && !isShared && about.length === 1 && !loading ? getChildPayer(about[0], parents, today) : null;
  const payers = childPayer ? [...people, childPayer] : people;
  const isPayer = (id: string | null) => payers.some((person) => person.id === id);

  // Whoever adds it is most often who paid, and only the payer can change it later.
  const savedPayer = saved
    ? ((editing ? findPayerId(editing, parents) : saved.payer_user_id) ??
      (childPayer?.name === saved.payer.trim() ? childPayer.id : null))
    : null;
  const payerId = isPayer(chosenPayer)
    ? chosenPayer
    : saved
      ? savedPayer
      : isPerson(userId)
        ? userId
        : (people[0]?.id ?? null);
  const payer = payers.find((person) => person.id === payerId)?.name ?? typedPayer;

  // The same as last time: it is most often shared with the same people.
  const { data: sharedCosts } = useExpenses(isShared && !saved ? sharedId : undefined);
  const { data: account } = useCurrentUser();
  const firstSharers = isShared
    ? getFirstSharers(
        userId,
        sharedCosts ?? [],
        people.map(({ id }) => id),
        readHousehold(account?.user_metadata?.household) === "together"
          ? parents.filter((parent) => parent.isFamily && !parent.isKid).map(({ user_id }) => user_id)
          : [],
      )
    : getDefaultSharers(parents, today);

  const split: SplitChoice = chosenSplit?.sharers.every(isPerson)
    ? chosenSplit
    : saved
      ? getSplitChoice(withSharers({ ...saved, date: editing?.date ?? today }, parents), memberIds)
      : {
          sharers: chat ? people.map(({ id }) => id) : firstSharers,
          parts: null,
        };

  // --- A debt, in a chat ------------------------------------------------------
  const debtor = chat?.people.length === 1 ? chat.people[0] : undefined;
  // What they owe is counted for each child.
  const debtChildId = debtor && childIds.length === 1 ? childIds[0] : undefined;
  const balances = useChildBalances(debtChildId);
  const owed = balances.debts.find(
    ({ from, to }) => !!debtor && from.userId === debtor.userId && to.userId === userId,
  );
  const rest =
    owed &&
    getRest(owed, getOpenPayments(balances.payments, owed, debtChildId), debtChildId);
  const kind: Kind = chosenKind === "debt" && rest && rest.amount > 0 ? "debt" : "cost";

  const isRepeating = !!repeat && kind !== "debt";
  /** Money for you, in a chat with whoever is to pay it. The rest is only written down. */
  const asking =
    !!chat && (kind === "debt" || (!isRepeating && payerId === userId));

  const involved = [
    ...new Set([...split.sharers, ...(payerId && isPerson(payerId) ? [payerId] : [])]),
  ];
  // Before expense_outside_people.sql has been run, a child that not everyone shares
  // is only named in the request.
  const notShared = chat
    ? about.filter((child) => involved.some((id) => !isMemberOf(child.id, id)))
    : [];
  const outside = involved.filter((id) => notShared.some((child) => !isMemberOf(child.id, id)));
  // Whoever does not share the child can still be asked for a part of what it cost.
  const { data: canAskOutside = false } = useCanAskOutside(asking && outside.length > 0);
  const isExpense =
    about.length > 0 && (notShared.length === 0 || (asking && kind === "cost" && canAskOutside));

  const total = parseAmount(amount);
  /** What each of those who are asked pays, and what is left for you. */
  const getRequest = (): { amounts: Record<string, number>; mine: number } | null => {
    if (!total) return null;
    if (kind === "debt" && debtor) return { amounts: { [debtor.userId]: total }, mine: 0 };
    const ids = split.sharers.filter((id) => id !== userId);
    const { uneven, weights } = getSplit(split, total, userId);
    if (!uneven) return splitRequest(total, ids.length < split.sharers.length ? "half" : "whole", ids);
    if (!weights) return null;
    const { [userId]: mine = 0, ...amounts } = weights;
    return Object.keys(amounts).length > 0 ? { amounts, mine } : null;
  };
  const request = asking ? getRequest() : null;
  const asked = (chat?.people ?? []).filter((person) => request?.amounts[person.userId]);
  const askedSum =
    asked.reduce((sum, { userId: id }) => sum + Math.round(request!.amounts[id] * 100), 0) / 100;

  // Someone who shares another of the children would otherwise just be gone.
  const others = new Map(
    Object.values(guardians)
      .flat()
      .filter((guardian) => !guardian.isKid && !memberIds.includes(guardian.userId))
      .map((guardian) => [guardian.userId, guardian.name]),
  );
  const notLinked =
    chat || saved || isShared || loading || childIds.length === 0 || people.length === 0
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

  const photo = receipt && "uri" in receipt ? receipt.uri : null;
  /** One for each child, as they need not be shared with the same people. Null when it failed. */
  /**
   * Null when nothing should be saved. A photo can't wait for internet but a
   * cost can, so with `mayWait` it may be saved without the photo.
   */
  const uploadReceipts = async (mayWait = false): Promise<(string | null)[] | null> => {
    const path = receipt && "path" in receipt ? receipt.path : null;
    if (!photo) return childIds.map(() => path);
    try {
      setUploading(true);
      return await Promise.all(childIds.map((id) => uploadReceipt(id, photo)));
    } catch (cause) {
      if (!isOffline() && !isConnectionError(cause)) {
        alertFailed(t("expenses.receiptFailed"));
        return null;
      }
      if (!mayWait) {
        Alert.alert(t("expenses.photoNeedsInternet"), t("care.needsInternet"));
        return null;
      }
      return await new Promise((resolve) =>
        Alert.alert(t("expenses.photoNeedsInternet"), t("expenses.photoLater"), [
          { text: t("common.cancel"), style: "cancel", onPress: () => resolve(null) },
          {
            text: t("expenses.saveWithoutPhoto"),
            onPress: () => resolve(childIds.map(() => null)),
          },
        ]),
      );
    } finally {
      setUploading(false);
    }
  };

  const sendRequest = async (what: string, sum: number) => {
    if (split.sharers.every((id) => id === userId) && kind === "cost") {
      return setError(t("payments.needPerson"));
    }
    if (!request || asked.length === 0) return setError(t("expenses.needShares"));
    const isNew = kind !== "debt" && isExpense;
    // Before anything is sent, so that it can be tried again.
    const receipts = isNew && photo ? await uploadReceipts() : [];
    if (!receipts) return;
    const { uneven } = getSplit(split, sum, userId);
    const ids = Object.keys(request.amounts);
    const sharedWith = request.mine ? [userId, ...ids] : ids;
    send(
      {
        people: asked,
        amounts: request.amounts,
        currency,
        note: isExpense || !childNames ? what : `${what} · ${childNames}`,
        childIds: isExpense ? childIds : [],
        childNames: isExpense ? childNames : "",
        conversationId: chat?.conversationId,
        expense: isNew
          ? {
              amount: sum,
              date,
              sharedWith,
              weights:
                (uneven || outside.length > 0) && sharedWith.length > 1
                  ? { ...(request.mine ? { [userId]: request.mine } : {}), ...request.amounts }
                  : undefined,
              receipts: receipts.filter((path): path is string => !!path),
            }
          : undefined,
      },
      () => {
        onClose();
        // Who does not share the child cannot open the one that is saved.
        if (photo && (!isNew || outside.length > 0)) chat?.onSendPhoto(photo);
      },
    );
  };

  const save = async () => {
    if (!chat && childIds.length === 0) return setError(t("personal.chooseWho"));
    if (kind !== "debt" && !description.trim()) return setError(t("expenses.needDescription"));
    if (!total) return setError(t("expenses.needAmount"));
    if (!date) return setError(t("expenses.needDate"));
    if (differ && !editing) return setError(t("payments.currenciesDiffer"));
    // Not before it is known who shares each of them.
    if (loading) return;
    setError(null);
    if (asking) {
      const reasons =
        kind === "debt" && owed && debtChildId
          ? describeReasons(getReasons(debtChildId, balances, owed))
          : description.trim();
      return sendRequest(reasons, total);
    }

    // Only a request can be without a child: there is nowhere else to keep it.
    if (childIds.length === 0) return setError(t("payments.needChild"));
    if (!isExpense) return setError(t("payments.notAllShare"));
    if (!payer.trim()) return setError(t("expenses.needPayer"));
    const interval = isRepeating ? repeat : null;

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
        // Without a child there is nobody it is shared with unless they are chosen.
        isShared ? [] : getDefaultSharers(parentsOf[index].data ?? [], isRepeating ? today : date),
        saved,
      );
      if (!shares) return setError(t("expenses.needShares"));
      rows.push({
        child_id: part.childId,
        description: description.trim(),
        amount: part.amount,
        payer: payer.trim(),
        payer_user_id: payerId === childPayer?.id ? null : payerId,
        ...shares,
      });
    }

    const whenSaved = {
      onSuccess: () => {
        if (!saved) showToast(t(isRepeating ? "expenses.recurringAdded" : "expenses.added"));
        onClose();
      },
      onError: (cause: unknown) =>
        setError(
          t(
            !isNotInstalled(cause)
              ? "expenses.saveFailed"
              : isRepeating
                ? "expenses.intervalNotReady"
                : "expenses.shareNotReady",
          ),
        ),
    };
    if (interval) {
      saveRecurring.mutate(
        {
          templates: rows.map((row) => ({
            ...row,
            day_of_month: Math.min(Number(date.slice(8)), 28),
            start_date: date,
            interval_unit: interval.unit,
            interval_count: interval.count,
          })),
          userId,
          editingId: editingRecurring?.id,
        },
        whenSaved,
      );
      return;
    }

    const receipts = await uploadReceipts(!editing);
    if (!receipts) return;
    // Only whoever paid can take it away again.
    const mine = rows.every(({ payer_user_id: by }) => !by || by === userId);
    const undoChange =
      editing &&
      (await beforeChange("expenses", [editing.id], Object.keys({ ...rows[0], date, receipt_url: null })
        .filter((column) => column !== "child_id")));
    saveExpense.mutate(
      {
        expenses: rows.map((row, index) => ({ ...row, date, receipt_url: receipts[index] })),
        label: `${description.trim()} · ${total}`,
        userId,
        editingId: editing?.id,
      },
      {
        ...whenSaved,
        onSuccess: (ids) => {
          if (editing) showToast(t("common.saved"), undoChange ?? undefined);
          else {
            showToast(
              t(isOffline() ? "offline.saved" : "expenses.added"),
              mine ? undoAdded([{ table: "expenses", ids }]) : undefined,
            );
          }
          onClose();
        },
      },
    );
  };

  const confirmDelete = () => {
    if (!saved) return;
    const remove = () => {
      try {
        removeWithUndo(editing ? "expenses" : "recurring_expenses", [saved.id]);
        onClose();
      } catch {
        alertNotSaved();
      }
    };
    Alert.alert(
      t(editing ? "expenses.deleteTitle" : "expenses.recurringDeleteTitle"),
      t(editing ? "expenses.deleteBody" : "expenses.recurringDeleteBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.delete"),
          style: "destructive",
          onPress: remove,
        },
      ],
    );
  };

  const showsChoice =
    !saved &&
    (children.length > 1 || ((!!chat || offersShared || isShared) && children.length > 0));
  const saving = uploading || sending || saveExpense.isPending || saveRecurring.isPending;

  /** Empty again, for a new cost in a sheet that stays. */
  const reset = () => {
    setChosen(null);
    setChosenKind("cost");
    setDescription("");
    setAmount("");
    setDate(firstDate());
    setRepeat(firstRepeat());
    setChosenPayer(null);
    setTypedPayer("");
    setChosenSplit(null);
    setReceipt(null);
    setError(null);
  };

  const chips = { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm } as const;
  const label = (text: string, marginTop = 0) => (
    <AppText variant="label" tone="secondary" style={{ marginTop, marginBottom: 4 }}>
      {text}
    </AppText>
  );
  const caption = (text: string) => (
    <AppText variant="caption" tone="secondary" style={{ marginTop: spacing.sm }}>
      {text}
    </AppText>
  );
  const kinds = [
    { value: "cost" as const, label: t("expenses.kindCost") },
    ...(rest && rest.amount > 0
      ? [{ value: "debt" as const, label: t("payments.debt", { amount: money(rest.amount) }) }]
      : []),
  ];

  return {
    reset,
    /** What has been chosen, or null when nobody has touched it. */
    chosenChildIds: chosen,
    setChosenChildIds: setChosen,
    title: chat
      ? t("payments.request")
      : t(
          editing
            ? "expenses.editTitle"
            : editingRecurring
              ? "expenses.recurringEdit"
              : "expenses.newTitle",
        ),
    subtitle:
      saved || (!chat && !showsChoice && children.length === 1) ? about.map(({ name }) => name.trim())[0] : undefined,
    footer: saved ? (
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
        label={
          !asking
            ? t(isRepeating ? "expenses.recurringAdd" : "expenses.add")
            : askedSum
              ? t("payments.askFor", {
                  name:
                    asked.length > 1
                      ? t("payments.people", { count: `${asked.length}` })
                      : asked[0].name,
                  amount: money(askedSum),
                })
              : t("payments.send")
        }
        loading={saving}
        onPress={() => void save()}
      />
    ),
    body: (
      <>
        {showsChoice ? (
          <View style={{ marginBottom: spacing.sm }}>
            {label(t("personal.who"))}
            <View style={chips}>
              {children.length > 1 ? (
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
              ) : null}
              {children.map(({ id, name }) => (
                <Chip
                  key={id}
                  label={name.trim()}
                  selected={childIds.includes(id)}
                  onPress={() =>
                    choose(
                      childIds.includes(id)
                        ? childIds.filter((other) => other !== id)
                        : [...childIds.filter((other) => !isSharedCosts(other)), id],
                    )
                  }
                />
              ))}
              {offersShared || isShared ? (
                <Chip
                  label={t("expenses.withoutChild")}
                  selected={isShared}
                  onPress={() => choose([sharedId ?? newGroup.id])}
                />
              ) : null}
            </View>
            {childIds.length > 1
              ? caption(t(common ? "expenses.splitByChild" : "payments.currenciesDiffer"))
              : chat && childIds.length === 0
                ? caption(t("payments.withoutChildHint"))
                : null}
          </View>
        ) : null}

        {kinds.length > 1 ? (
          <View style={{ marginBottom: spacing.sm }}>
            <Segmented
              options={kinds}
              value={kind}
              onChange={(value) => {
                setChosenKind(value);
                setError(null);
                if (value === "debt") setAmount(String(rest?.amount ?? ""));
                else if (kind === "debt") setAmount("");
              }}
              compact
            />
          </View>
        ) : null}

        {kind === "debt" ? null : (
          <Field
            label={t("payments.what")}
            value={description}
            onChangeText={(value) => {
              setDescription(value);
              setError(null);
            }}
            placeholder={t(isShared ? "expenses.sharedPlaceholder" : "payments.whatPlaceholder")}
            autoCapitalize="sentences"
            maxLength={saved ? undefined : 50}
            autoFocus={autoFocus && !saved && childIds.length > 0}
          />
        )}

        <View style={{ flexDirection: "row", gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <Field
              label={differ ? t("payments.amount") : t("expenses.amountIn", { currency })}
              value={amount}
              onChangeText={(value) => {
                setAmount(value);
                setError(null);
              }}
              placeholder="0"
              keyboardType="decimal-pad"
            />
          </View>
          {kind === "debt" ? null : (
            <View style={{ flex: 1 }}>
              <DateField
                label={t(isRepeating ? "expenses.firstTime" : "expenses.date")}
                value={date}
                onChange={setDate}
                maximumDate={isRepeating ? undefined : new Date()}
                short
              />
            </View>
          )}
        </View>

        {kind === "debt" ? null : people.length > 0 ? (
          <CostSplit
            people={people}
            userId={userId}
            childPayer={childPayer}
            payerLabel={t(isRepeating ? "expenses.whoPays" : "expenses.whoPaid")}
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
            amount={total}
            currency={currency}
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

        {isShared && !loading
          ? caption(
              t(
                people.length === 1
                  ? "expenses.sharedNobody"
                  : involved.every((id) => id === userId)
                    ? "personal.hint"
                    : "expenses.sharedSeenBy",
              ),
            )
          : null}
        {notLinked.length > 0 ? caption(notLinked.join("\n")) : null}

        {kind === "debt" || editing ? null : (
          <RepeatField
            value={repeat}
            onChange={(value) => {
              if (value && !ensurePro({ title: "pro.recurring", close: leave })) return;
              setRepeat(value);
              setError(null);
              // Something that happens once is never in the future.
              if (!value && date > today) setDate(today);
            }}
            canBeOnce={!editingRecurring}
          />
        )}

        {isRepeating ? null : (
          <View style={{ marginTop: spacing.md }}>
            <ReceiptField
              value={receipt}
              onChange={setReceipt}
              canPick={() => ensurePro({ title: "pro.receipts", close: leave })}
            />
          </View>
        )}

        {isRepeating
          ? caption(t("expenses.recurringHint"))
          : chat && isExpense && kind !== "debt"
            ? caption(t("payments.alsoInExpenses"))
            : null}
        {editing && editing.outside_amount > 0
          ? caption(t("expenses.outsidePart", { amount: money(editing.outside_amount) }))
          : null}
        {outside.length > 0 && !isExpense
          ? caption(
              t("payments.childNotShared", {
                child: notShared.map((child) => child.name.trim()).join(", "),
                name: outside.map(nameOf).join(", "),
              }),
            )
          : null}
        {asking && usesSwish(getCountry()) && currency !== "SEK" && !differ
          ? (
              <AppText
                variant="caption"
                tone="primary"
                accessibilityRole="button"
                style={{ marginTop: spacing.sm }}
                onPress={() => {
                  onClose();
                  router.push("/settings");
                }}
              >
                {t("payments.swishOnlySek")}
              </AppText>
            )
          : null}

        {error ? (
          <AppText variant="footnote" tone="danger" style={{ marginTop: spacing.md }}>
            {error}
          </AppText>
        ) : null}
      </>
    ),
  };
}
