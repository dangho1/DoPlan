import { AppText, Button, Chip, Field, Segmented, Sheet, showToast } from "@/components/ui";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { isNotInstalled, toPartsColumn, useRequestPayment } from "@/hooks/queries/useExpenses";
import { useUserProfile } from "@/hooks/queries/useUserProfile";
import { useChildBalances } from "@/hooks/useChildBalances";
import { useTheme } from "@/hooks/useTheme";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { commonCurrency, currencyForRegion, formatMoney } from "@/lib/currency";
import { getLocale, useLanguage } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import { getCountry } from "@/lib/country";
import { usesSwish } from "@/lib/paymentMethod";
import {
  getOpenPayments,
  getRest,
  parseAmount,
  scaleParts,
  splitRequest,
  type ChildPart,
  type RequestSplit,
} from "@/lib/settleUp";
import { uploadReceipt } from "@/lib/receipts";
import { useSubscription } from "@/lib/subscription";
import { swishNumber } from "@/lib/swish";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Alert, View } from "react-native";
import { ReceiptField, type Receipt } from "./ReceiptField";

type Person = { userId: string; name: string };

/**
 * Asks one or several for money. In a chat it is about something new, which is also
 * added to Expenses, or about what they already owe. From Expenses it is only
 * about what they owe.
 */
export function PaymentRequestSheet({
  visible,
  onClose,
  userId,
  people,
  conversationId,
  debtParts,
  onSendPhoto,
}: {
  visible: boolean;
  onClose: () => void;
  userId: string;
  /** Who can be asked. */
  people: Person[];
  conversationId?: string;
  /** What they owe for each child, when that is what it is about. */
  debtParts?: ChildPart[];
  /** Sends a receipt as a picture in the chat, when there is no expense to save it on. */
  onSendPhoto?: (uri: string) => void;
}) {
  const { t } = useLanguage();
  const { spacing } = useTheme();
  const router = useRouter();
  const { isPro, isLoading: checkingPro } = useSubscription();
  const { data: children = [] } = useChildren(userId);
  const { data: guardians = {} } = useChildGuardians(children.map((child) => child.id));
  const { data: profile } = useUserProfile(userId);
  const request = useRequestPayment();

  const [personIds, setPersonIds] = useState(people.length === 1 ? [people[0].userId] : []);
  const [chosen, setChosen] = useState<string[] | null>(
    debtParts?.map((part) => part.childId) ?? null,
  );
  const [aboutDebt, setAboutDebt] = useState(!!debtParts);
  const [what, setWhat] = useState("");
  const [amount, setAmount] = useState<string | null>(null);
  const [split, setSplit] = useState<RequestSplit>("half");
  const [parts, setParts] = useState<Record<string, string>>({});
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const asked = people.filter((item) => personIds.includes(item.userId));
  const several = asked.length > 1;
  // What only makes sense between two: a debt, and "half".
  const person = several ? undefined : asked[0];
  const askedName = several
    ? t("payments.people", { count: `${asked.length}` })
    : (person?.name ?? "");
  const sharesWith = (childId: string, id: string) =>
    !!guardians[childId]?.some((guardian) => guardian.userId === id);
  const isShared = (child: { id: string }) =>
    asked.every((item) => sharesWith(child.id, item.userId));
  // The same children to choose from in every chat. Most of what parents pay each
  // other is about one they share, so that one is chosen from the start.
  const about = chosen
    ? children.filter((child) => chosen.includes(child.id))
    : children.filter(isShared).slice(0, 1);
  // Everyone who is asked has to share the child for it to be added to Expenses.
  // Otherwise the child is only named in the request.
  const notShared = about.filter((child) => !isShared(child));
  const withoutChild = asked.filter((item) =>
    notShared.some((child) => !sharesWith(child.id, item.userId)),
  );
  const isExpense = about.length > 0 && notShared.length === 0;
  const childIds = about.map((child) => child.id);
  const childNames = about.map((child) => child.name.trim()).join(", ");
  // What they owe is counted for each child.
  const childId = childIds.length === 1 ? childIds[0] : undefined;
  const { debts, payments } = useChildBalances(childId);
  const owed = debts.find(
    (item) => !!person && item.from.userId === person.userId && item.to.userId === userId,
  );
  const rest = owed && getRest(owed, getOpenPayments(payments, owed, childId), childId);
  const debt = debtParts
    ? { amount: Math.round(debtParts.reduce((sum, part) => sum + part.amount, 0) * 100) / 100 }
    : rest && rest.amount > 0
      ? rest
      : undefined;
  const settling = aboutDebt && !!debt;

  const country = getCountry();
  const common = commonCurrency(about.length > 0 ? about : children);
  const currency = common ?? currencyForRegion(country);
  const differ = about.length > 0 && !common;
  const money = (value: number) => formatMoney(value, currency, getLocale());
  const swish = usesSwish(country);
  // From My details. Without it, whoever pays fills it in when they open Swish.
  const number = swish && currency === "SEK" ? swishNumber(profile?.phone_number, true) : null;

  const total = settling && amount === null ? debt.amount : parseAmount(amount ?? "");
  const splitting = isExpense && !settling;
  const ids = asked.map(({ userId: id }) => id);
  const result = splitRequest(total, settling ? "whole" : split, ids, parts);
  const share = result && total ? Math.round((total - result.mine) * 100) / 100 : null;

  const choose = (ids: string[]) => {
    setChosen(ids);
    setError(null);
  };

  const choosePeople = (next: string[]) => {
    setPersonIds(next);
    setError(null);
  };

  const send = async () => {
    if (asked.length === 0) return setError(t("payments.needPerson"));
    if (!settling && !what.trim()) return setError(t("expenses.needDescription"));
    if (!total) return setError(t("expenses.needAmount"));
    if (!result || !share) {
      const missing =
        !settling && split === "other"
          ? asked.find((item) => !parseAmount(parts[item.userId] ?? ""))
          : undefined;
      return setError(
        missing ? t("payments.needPart", { name: missing.name }) : t("payments.partTooBig"),
      );
    }
    if (differ) return setError(t("payments.currenciesDiffer"));
    if (isExpense && !isPro) {
      onClose();
      if (!checkingPro) router.push("/paywall");
      return;
    }
    if (isOffline()) {
      Alert.alert(t("offline.needsInternet"), t("offline.needsInternetBody"));
      return;
    }
    setError(null);
    const photo = receipt && "uri" in receipt ? receipt.uri : null;
    let receipts: string[] = [];
    if (photo && splitting) {
      try {
        setUploading(true);
        // Before anything is sent, so that it can be tried again.
        receipts = await Promise.all(childIds.map((id) => uploadReceipt(id, photo)));
      } catch {
        Alert.alert(t("expenses.receiptFailed"), t("common.tryAgain"));
        return;
      } finally {
        setUploading(false);
      }
    }
    const note = settling
      ? null
      : [what.trim(), isExpense ? null : childNames].filter(Boolean).join(" · ");
    request.mutate(
      {
        receipts,
        args: {
          p_from: ids[0],
          ...(several ? { p_people: result.amounts } : {}),
          p_amount: share,
          p_currency: currency,
          p_message: [
            t("payments.message", {
              name: asked.map(({ name }) => name).join(", "),
              amount: money(share),
            }),
            note,
            isExpense ? childNames : null,
          ]
            .filter(Boolean)
            .join(" · "),
          p_note: note ?? undefined,
          p_children:
            debtParts?.map((part) => part.childId) ?? (isExpense ? childIds : undefined),
          ...(debtParts && debtParts.length > 1
            ? { p_child_parts: toPartsColumn(scaleParts(debtParts, share)) }
            : {}),
          p_conversation: conversationId,
          p_swish_number: number ?? undefined,
          ...(splitting
            ? {
                p_expense_amount: total,
                p_shared_with: result.mine ? [userId, ...ids] : ids,
                p_share_weights:
                  split === "other" && (result.mine || several)
                    ? { ...(result.mine ? { [userId]: result.mine } : {}), ...result.amounts }
                    : undefined,
                p_payer_name: profile?.display_name || t("child.guardian"),
                p_date: formatLocalDateKey(new Date()),
              }
            : {}),
        },
      },
      {
        onSuccess: (receiptsSaved) => {
          showToast(t("payments.requestSent", { name: askedName }));
          onClose();
          if (photo && !splitting) onSendPhoto?.(photo);
          if (!receiptsSaved) {
            Alert.alert(t("expenses.receiptFailed"), t("payments.receiptLater"));
          }
        },
        onError: (cause) =>
          isNotInstalled(cause)
            ? Alert.alert(t("payments.notReady"), t("inbox.reminderUnavailableBody"))
            : Alert.alert(t("payments.requestFailed"), t("common.tryAgain")),
      },
    );
  };

  const chips = { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm } as const;
  const label = (text: string) => (
    <AppText variant="label" tone="secondary" style={{ marginBottom: 4 }}>
      {text}
    </AppText>
  );

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("payments.request")}
      subtitle={debtParts ? [person?.name, childNames].filter(Boolean).join(" · ") : undefined}
      footer={
        <Button
          label={
            share
              ? t("payments.askFor", { name: askedName, amount: money(share) })
              : t("payments.send")
          }
          loading={uploading || request.isPending}
          onPress={() => void send()}
        />
      }
    >
      {people.length > 1 ? (
        <View style={{ marginBottom: spacing.sm }}>
          {label(t("payments.who"))}
          <View style={chips}>
            <Chip
              label={t("payments.everyone")}
              selected={asked.length === people.length}
              onPress={() =>
                choosePeople(
                  asked.length === people.length ? [] : people.map((item) => item.userId),
                )
              }
            />
            {people.map((item) => (
              <Chip
                key={item.userId}
                label={item.name}
                selected={personIds.includes(item.userId)}
                onPress={() =>
                  choosePeople(
                    personIds.includes(item.userId)
                      ? personIds.filter((id) => id !== item.userId)
                      : [...personIds, item.userId],
                  )
                }
              />
            ))}
          </View>
        </View>
      ) : null}

      {!debtParts && children.length > 0 ? (
        <View style={{ marginBottom: spacing.sm }}>
          {label(t("payments.child"))}
          <View style={chips}>
            {children.length > 1 ? (
              <Chip
                label={t("calendar.allChildren")}
                selected={about.length === children.length}
                onPress={() =>
                  choose(about.length === children.length ? [] : children.map(({ id }) => id))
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
                    childIds.includes(id) ? childIds.filter((other) => other !== id) : [...childIds, id],
                  )
                }
              />
            ))}
            <Chip
              label={t("payments.noChild")}
              selected={about.length === 0}
              onPress={() => choose([])}
            />
          </View>
        </View>
      ) : null}

      {!debtParts && debt ? (
        <View style={{ marginBottom: spacing.sm }}>
          <Segmented
            options={[
              { value: "new", label: t("payments.newCost") },
              { value: "debt", label: t("payments.debt", { amount: money(debt.amount) }) },
            ]}
            value={settling ? "debt" : "new"}
            onChange={(value) => {
              setAboutDebt(value === "debt");
              setAmount(null);
              setError(null);
            }}
            compact
          />
        </View>
      ) : null}

      {settling ? null : (
        <Field
          label={t("payments.what")}
          value={what}
          onChangeText={(value) => {
            setWhat(value);
            setError(null);
          }}
          placeholder={t("payments.whatPlaceholder")}
          autoCapitalize="sentences"
          maxLength={50}
        />
      )}
      <Field
        label={differ ? t("payments.amount") : t("expenses.amountIn", { currency })}
        value={amount ?? (settling ? String(debt.amount) : "")}
        onChangeText={(value) => {
          setAmount(value);
          setError(null);
        }}
        placeholder="0"
        keyboardType="decimal-pad"
      />

      {settling ? null : (
        <View style={{ marginBottom: spacing.sm }}>
          {label(
            person ? t("payments.pays", { name: person.name }) : t("payments.howSplit"),
          )}
          <Segmented
            options={[
              { value: "half", label: t(several ? "payments.withMe" : "payments.half") },
              { value: "whole", label: t(several ? "payments.withoutMe" : "payments.whole") },
              { value: "other", label: t(several ? "payments.uneven" : "payments.other") },
            ]}
            value={split}
            onChange={(value) => {
              setSplit(value);
              setError(null);
            }}
            compact
          />
          {split === "other"
            ? asked.map((item, index) => (
                <Field
                  key={item.userId}
                  // With several fields it has to say whose it is, also when filled in.
                  label={several ? `${t("payments.pays", { name: item.name })} (${currency})` : undefined}
                  accessibilityLabel={t("payments.pays", { name: item.name })}
                  containerStyle={{ marginTop: spacing.sm, marginBottom: 0 }}
                  value={parts[item.userId] ?? ""}
                  onChangeText={(value) => {
                    setParts((current) => ({ ...current, [item.userId]: value }));
                    setError(null);
                  }}
                  placeholder={several ? "0" : t("payments.partPlaceholder", { name: item.name })}
                  keyboardType="decimal-pad"
                  autoFocus={index === 0}
                />
              ))
            : null}
          {result && (several || split === "other") ? (
            <AppText variant="footnote" tone="secondary" style={{ marginTop: spacing.sm }}>
              {[
                ...(split === "other"
                  ? []
                  : asked.map(({ userId: id, name }) =>
                      t("payments.personPays", { name, amount: money(result.amounts[id]) }),
                    )),
                split === "other"
                  ? t("payments.youPayRest", { amount: money(result.mine) })
                  : result.mine
                    ? t("payments.youPay", { amount: money(result.mine) })
                    : null,
              ]
                .filter(Boolean)
                .join("\n")}
            </AppText>
          ) : null}
        </View>
      )}

      {splitting || onSendPhoto ? (
        <View style={{ marginBottom: spacing.sm }}>
          <ReceiptField value={receipt} onChange={setReceipt} />
        </View>
      ) : null}

      {differ || (swish && currency !== "SEK") ? (
        <AppText
          variant="caption"
          tone="primary"
          accessibilityRole="button"
          onPress={() => {
            onClose();
            router.push("/settings");
          }}
          style={{ marginBottom: spacing.xs }}
        >
          {t(differ ? "payments.currenciesDiffer" : "payments.swishOnlySek")}
        </AppText>
      ) : null}
      {splitting ? (
        <AppText variant="caption" tone="secondary">
          {t(about.length > 1 ? "payments.splitInExpenses" : "payments.alsoInExpenses")}
        </AppText>
      ) : null}
      {withoutChild.length > 0 ? (
        <AppText variant="caption" tone="secondary">
          {t("payments.childNotShared", {
            child: notShared.map((child) => child.name.trim()).join(", "),
            name: withoutChild.map(({ name }) => name).join(", "),
          })}
        </AppText>
      ) : null}
      {error ? (
        <AppText variant="footnote" tone="danger" style={{ marginTop: spacing.sm }}>
          {error}
        </AppText>
      ) : null}
    </Sheet>
  );
}
