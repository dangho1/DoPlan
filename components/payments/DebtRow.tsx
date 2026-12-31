import { alertFailed } from "@/lib/alertNotSaved";
import { PaymentActions } from "@/components/payments/PaymentActions";
import { PaymentRequestSheet } from "@/components/payments/PaymentRequestSheet";
import { SwishNumberSheet } from "@/components/payments/SwishNumberSheet";
import { AppText, Button, showToast } from "@/components/ui";
import { useCanPayForSeveral, type ExpenseSettlement } from "@/hooks/queries/useExpenses";
import { getParentName, type Parent } from "@/hooks/useChildBalances";
import { useSavePaid } from "@/hooks/useSavePaid";
import { useTheme } from "@/hooks/useTheme";
import { getCountry } from "@/lib/country";
import { formatMoney } from "@/lib/currency";
import {
  describeReasons,
  getPersonTotal,
  getUnexplained,
  type DebtReason,
  type SplitDebt,
} from "@/lib/familyExpenses";
import { getLocale, useLanguage } from "@/lib/i18n";
import { usesSwish } from "@/lib/paymentMethod";
import { payWithSwish } from "@/lib/payWithSwish";
import type { Debt } from "@/lib/settleUp";
import type { SwishPaid } from "@/lib/startedSwish";
import { isForeignNumber, swishNumber } from "@/lib/swish";
import React, { useState } from "react";
import { Alert, View } from "react-native";

/** As many reasons as fit without having to scroll past them. */
const SHOWN = 4;

/**
 * Everything one person is to pay another: what it is for, how much it is
 * together, and the buttons to settle all of it at once.
 */
export function DebtRow({
  debt,
  reasons,
  open,
  loose = [],
  rest,
  currency,
  userId,
  parents,
  names,
  childList,
  ensurePro,
}: {
  debt: Debt;
  /** The costs it is made of. */
  reasons: readonly DebtReason[];
  /** The part of the debt that is asked for already. */
  open: readonly ExpenseSettlement[];
  /** Requests that are not part of a debt. */
  loose?: readonly ExpenseSettlement[];
  rest: SplitDebt;
  currency: string;
  userId: string | undefined;
  parents: readonly Parent[];
  /** For those who share no child. */
  names?: Record<string, string>;
  /** For their names. */
  childList: readonly { id: string; name: string }[];
  ensurePro: () => boolean;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const savePaid = useSavePaid(userId);
  const [saving, setSaving] = useState(false);
  const [asking, setAsking] = useState(false);
  const [askNumber, setAskNumber] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [oneByOne, setOneByOne] = useState(false);

  const several = rest.parts.length > 1;
  const { data: canPayForSeveral } = useCanPayForSeveral(several);

  const money = (amount: number) => formatMoney(amount, currency, getLocale());
  const nameOf = (id: string) => {
    const parent = parents.find((entry) => entry.user_id === id);
    return parent ? getParentName(parent) : (names?.[id] ?? t("child.guardian"));
  };
  const childNames = (ids: readonly string[]) =>
    childList
      .filter(({ id }) => ids.includes(id))
      .map(({ name }) => name.trim())
      .join(", ");
  const shortDate = (date: string) =>
    new Date(`${date}T00:00:00`).toLocaleDateString(getLocale(), { day: "numeric", month: "short" });

  const iOwe = debt.from.userId === userId;
  const mine = iOwe || debt.to.userId === userId;
  const otherId = iOwe ? debt.to.userId : debt.from.userId;
  const otherName = nameOf(otherId);
  const total = getPersonTotal(debt, loose);
  // What is left can go the other way, when some of it is asked for already.
  const restIsMine = rest.from.userId === userId;
  // An older database cannot save one payment for several children.
  const canSettleRest = mine && rest.amount > 0 && (!several || !!canPayForSeveral);

  const toPay = [...open, ...loose].filter((payment) => payment.from_user_id === userId);
  const why = describeReasons([
    ...reasons,
    ...loose.map((payment) => ({ description: payment.note ?? "" })),
  ]);
  const everything: SwishPaid = {
    paymentIds: toPay.map(({ id }) => id),
    rest:
      canSettleRest && restIsMine
        ? {
            fromUserId: rest.from.userId,
            toUserId: rest.to.userId,
            amount: rest.amount,
            currency,
            parts: rest.parts,
            note: describeReasons(reasons) || undefined,
          }
        : undefined,
  };
  const payTotal =
    (Math.round((everything.rest?.amount ?? 0) * 100) +
      toPay.reduce((sum, { amount }) => sum + Math.round(amount * 100), 0)) /
    100;

  // Only for those who have Swish: both have to live where it exists.
  const phone =
    parents.find((parent) => parent.user_id === otherId)?.phone_number ??
    toPay.find((payment) => payment.swish_number)?.swish_number;
  const savedNumber = swishNumber(phone, true);
  const canSwish = usesSwish(getCountry()) && currency === "SEK" && !isForeignNumber(phone);
  // A request can be paid by anyone; keeping count of a debt is part of Pro.
  const allowed = () => !everything.rest || ensurePro();

  const save = async (paid: SwishPaid, message?: string) => {
    setSaving(true);
    try {
      await savePaid(paid);
      if (message) showToast(message);
    } catch {
      alertFailed(t("expenses.recordFailed"));
    } finally {
      setSaving(false);
    }
  };

  const confirmPaid = () => {
    if (!allowed()) return;
    const values = { name: otherName, amount: money(payTotal) };
    Alert.alert(t("payments.sentTitle", values), t("payments.sentBody", values), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("payments.sentYes"),
        onPress: () => void save(everything, t("payments.paidToast", values)),
      },
    ]);
  };

  const confirmReceived = () => {
    if (!ensurePro()) return;
    const values = { name: otherName, amount: money(rest.amount) };
    Alert.alert(t("payments.gotTitle", values), t("payments.gotBody", values), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("payments.gotYes"),
        onPress: () =>
          void save({
            paymentIds: [],
            rest: {
              fromUserId: rest.from.userId,
              toUserId: rest.to.userId,
              amount: rest.amount,
              currency,
              parts: rest.parts,
              note: describeReasons(reasons) || undefined,
            },
          }),
      },
    ]);
  };

  const openSwish = (number: string) => {
    if (!userId) return;
    void payWithSwish(
      userId,
      {
        number,
        amount: payTotal,
        message: why || "DoPlan",
        name: otherName,
        sum: money(payTotal),
      },
      everything,
    );
  };

  const line = (key: string, what: string, about: string, amount: number) => (
    <View key={key} style={{ flexDirection: "row", gap: spacing.sm }}>
      <AppText variant="footnote" numberOfLines={1} style={{ flex: 1 }}>
        {what}
        {about ? (
          <AppText variant="footnote" tone="secondary">
            {` · ${about}`}
          </AppText>
        ) : null}
      </AppText>
      <AppText variant="footnote">{money(amount)}</AppText>
    </View>
  );
  const unexplained = getUnexplained(debt, reasons);
  const lines = [
    ...loose.map((payment) =>
      line(payment.id, payment.note || t("payments.request"), shortDate(payment.date), payment.amount),
    ),
    ...reasons.map((reason) =>
      line(
        `${reason.id}-${reason.childId}`,
        reason.description,
        [childNames([reason.childId]), shortDate(reason.date)].filter(Boolean).join(" · "),
        reason.amount,
      ),
    ),
  ];
  const single = (payment: ExpenseSettlement) => (
    <View key={payment.id} style={{ gap: spacing.sm }}>
      {/* When it is the only line above, that says it already. */}
      {lines.length === 1 && loose.includes(payment) ? null : (
        <AppText variant="footnote" tone="secondary">
          {[
            t(payment.from_user_id === userId ? "payments.asksAmount" : "payments.waitingPay", {
              name: payment.from_user_id === userId ? otherName : nameOf(payment.from_user_id),
              amount: money(payment.amount),
            }),
            payment.note,
          ]
            .filter(Boolean)
            .join(" · ")}
        </AppText>
      )}
      <PaymentActions
        payment={payment}
        userId={userId}
        currency={currency}
        otherName={otherName}
        // One to several people is taken back for all of them, in the chat.
        show={payment.to_user_id === userId && payment.request_id ? "received" : undefined}
      />
    </View>
  );
  const link = (label: string, onPress: () => void) => (
    <AppText
      variant="footnote"
      weight="600"
      tone="primary"
      accessibilityRole="button"
      onPress={onPress}
      style={{ paddingVertical: 4 }}
    >
      {label}
    </AppText>
  );

  return (
    <View
      style={{
        gap: spacing.sm,
        paddingVertical: spacing.md,
        borderBottomWidth: 1,
        borderBottomColor: colors.line,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        <AppText variant="subhead" style={{ flex: 1 }}>
          {iOwe
            ? t("payments.youAreToPay", { name: otherName })
            : mine
              ? t("payments.isToPayYou", { name: otherName })
              : t("expenses.toPayTo", { from: nameOf(debt.from.userId), to: nameOf(debt.to.userId) })}
        </AppText>
        <AppText variant="subhead" tone={iOwe ? "danger" : "primary"}>
          {money(total)}
        </AppText>
      </View>

      <View style={{ gap: 4 }}>
        {showAll || lines.length <= SHOWN ? lines : lines.slice(0, SHOWN - 1)}
        {unexplained
          ? line(
              "unexplained",
              t(unexplained < 0 ? "payments.takenOff" : "payments.otherPart"),
              "",
              unexplained,
            )
          : null}
        {!showAll && lines.length > SHOWN
          ? link(t("expenses.showAll", { count: String(lines.length) }), () => setShowAll(true))
          : null}
      </View>

      {iOwe && payTotal > 0 ? (
        <>
          <View style={{ flexDirection: "row", gap: spacing.sm }}>
            <Button
              label={t("payments.havePaid")}
              size="sm"
              variant="secondary"
              style={{ flex: 1 }}
              disabled={saving}
              onPress={confirmPaid}
            />
            {canSwish ? (
              <Button
                label={t(lines.length > 1 ? "payments.swishAll" : "expenses.swish")}
                size="sm"
                style={{ flex: 1 }}
                disabled={saving}
                onPress={() => {
                  if (!allowed()) return;
                  if (savedNumber) openSwish(savedNumber);
                  else setAskNumber(true);
                }}
              />
            ) : null}
          </View>
          {toPay.length > 0 && !oneByOne
            ? link(t("payments.oneByOne"), () => setOneByOne(true))
            : null}
        </>
      ) : null}
      {iOwe ? (oneByOne ? toPay.map(single) : null) : mine ? [...open, ...loose].map(single) : null}

      {mine && several && rest.amount > 0 && canPayForSeveral === false ? (
        <AppText variant="footnote" tone="secondary">
          {t("payments.oneAtATime")}
        </AppText>
      ) : null}
      {canSettleRest && !restIsMine ? (
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <Button
            label={t("payments.received")}
            size="sm"
            variant="secondary"
            style={{ flex: 1 }}
            disabled={saving}
            onPress={confirmReceived}
          />
          <Button
            label={t("payments.request")}
            size="sm"
            style={{ flex: 1 }}
            onPress={() => {
              if (ensurePro()) setAsking(true);
            }}
          />
        </View>
      ) : null}

      {asking && userId ? (
        <PaymentRequestSheet
          visible
          onClose={() => setAsking(false)}
          userId={userId}
          person={{ userId: otherId, name: otherName }}
          parts={rest.parts}
          currency={currency}
          childNames={childNames(rest.parts.map(({ childId }) => childId))}
          note={describeReasons(reasons)}
        />
      ) : null}
      {askNumber ? (
        <SwishNumberSheet
          visible
          onClose={() => setAskNumber(false)}
          name={otherName}
          sum={money(payTotal)}
          onPay={openSwish}
        />
      ) : null}
    </View>
  );
}
