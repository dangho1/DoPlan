import { PaymentActions } from "@/components/payments/PaymentActions";
import { PaymentRequestSheet } from "@/components/payments/PaymentRequestSheet";
import { SwishNumberSheet } from "@/components/payments/SwishNumberSheet";
import { AppText, Button, showToast } from "@/components/ui";
import {
  useCanPayForSeveral,
  useRecordSettlement,
  type ExpenseSettlement,
} from "@/hooks/queries/useExpenses";
import { getParentName, type Parent } from "@/hooks/useChildBalances";
import { useTheme } from "@/hooks/useTheme";
import { formatMoney } from "@/lib/currency";
import type { SplitDebt } from "@/lib/familyExpenses";
import { getLocale, useLanguage } from "@/lib/i18n";
import { payWithSwish } from "@/lib/payWithSwish";
import { getCountry } from "@/lib/country";
import { usesSwish } from "@/lib/paymentMethod";
import { getPaymentChildren, getPaymentStatus, type Debt } from "@/lib/settleUp";
import { isForeignNumber, swishNumber } from "@/lib/swish";
import React, { useState } from "react";
import { Alert, View } from "react-native";

/** Who owes whom, what is on its way, and the buttons to settle the rest: for one child or several. */
export function DebtRow({
  debt,
  open,
  rest,
  currency,
  userId,
  parents,
  childList,
  ensurePro,
  details,
}: {
  debt: Debt;
  open: readonly ExpenseSettlement[];
  rest: SplitDebt;
  currency: string;
  userId: string | undefined;
  parents: readonly Parent[];
  /** For their names. */
  childList: readonly { id: string; name: string }[];
  ensurePro: () => boolean;
  /** What it is made of. */
  details?: React.ReactNode;
}) {
  const { t } = useLanguage();
  const { colors, spacing } = useTheme();
  const recordSettlement = useRecordSettlement();
  const [asking, setAsking] = useState(false);
  const [askNumber, setAskNumber] = useState(false);

  const several = rest.parts.length > 1;
  const { data: canPayForSeveral } = useCanPayForSeveral(several);

  const money = (amount: number) => formatMoney(amount, currency, getLocale());
  const nameOf = (id: string) => {
    const parent = parents.find((entry) => entry.user_id === id);
    return parent ? getParentName(parent) : t("child.guardian");
  };
  const childNames = (ids: readonly string[]) =>
    childList
      .filter(({ id }) => ids.includes(id))
      .map(({ name }) => name.trim())
      .join(", ");

  // What is left can go the other way, when some of it is already on its way.
  const iOwe = rest.from.userId === userId;
  const mine = iOwe || rest.to.userId === userId;
  const restName = (iOwe ? rest.to : rest.from).name.trim();

  // Only for those who have Swish: both have to live where it exists.
  const phone = parents.find((parent) => parent.user_id === rest.to.userId)?.phone_number;
  const savedNumber = swishNumber(phone, true);
  const canSwish = usesSwish(getCountry()) && currency === "SEK" && !isForeignNumber(phone);

  const record = () => {
    if (!userId) return;
    recordSettlement.mutate(
      {
        fromUserId: rest.from.userId,
        toUserId: rest.to.userId,
        amount: rest.amount,
        currency,
        parts: rest.parts,
        userId,
      },
      {
        onSuccess: () => {
          if (iOwe) showToast(t("payments.asked", { name: restName }));
        },
        onError: () => Alert.alert(t("expenses.recordFailed"), t("common.tryAgain")),
      },
    );
  };

  const confirm = () => {
    if (!ensurePro()) return;
    const values = { name: restName, amount: money(rest.amount) };
    Alert.alert(
      t(iOwe ? "payments.sentTitle" : "payments.gotTitle", values),
      t(iOwe ? "payments.sentBody" : "payments.gotBody", values),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t(iOwe ? "payments.sentYes" : "payments.gotYes"), onPress: record },
      ],
    );
  };

  const openSwish = (number: string) => {
    if (!userId) return;
    void payWithSwish(
      userId,
      {
        number,
        amount: rest.amount,
        message: `DoPlan ${childNames(rest.parts.map(({ childId }) => childId))}`,
        name: restName,
        sum: money(rest.amount),
      },
      {
        kind: "record",
        fromUserId: rest.from.userId,
        toUserId: rest.to.userId,
        amount: rest.amount,
        currency,
        parts: rest.parts,
      },
    );
  };

  return (
    <View
      style={{
        gap: spacing.sm,
        paddingVertical: 8,
        borderBottomWidth: 1,
        borderBottomColor: colors.line,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        <AppText variant="callout" style={{ flex: 1 }}>
          <AppText variant="callout" weight="600">
            {debt.from.name}
          </AppText>{" "}
          {t("expenses.owes", { name: debt.to.name })}
        </AppText>
        <AppText variant="callout" weight="600" tone="danger">
          {money(debt.amount)}
        </AppText>
      </View>
      {details}
      {open.map((payment) => {
        const iPay = payment.from_user_id === userId;
        const amount = money(payment.amount);
        const [payer, receiver] = [nameOf(payment.from_user_id), nameOf(payment.to_user_id)];
        const about = getPaymentChildren(payment);
        return (
          <View key={payment.id} style={{ gap: spacing.sm }}>
            <AppText variant="footnote" tone="secondary">
              {[
                getPaymentStatus(payment) === "requested"
                  ? t(iPay ? "payments.asksAmount" : "payments.waitingPay", {
                      name: iPay ? receiver : payer,
                      amount,
                    })
                  : payment.to_user_id === userId
                    ? `${t("payments.gotTitle")} ${amount}`
                    : t("payments.waitingFor", { name: receiver, amount }),
                payment.note,
                about.length > 1 ? childNames(about) : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </AppText>
            <PaymentActions
              payment={payment}
              userId={userId}
              currency={currency}
              otherName={iPay ? receiver : payer}
            />
          </View>
        );
      })}
      {!mine || rest.amount <= 0 ? null : several && !canPayForSeveral ? (
        canPayForSeveral === false ? (
          <AppText variant="footnote" tone="secondary">
            {t("payments.oneAtATime")}
          </AppText>
        ) : null
      ) : (
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          <Button
            label={t(iOwe ? "payments.havePaid" : "payments.received")}
            size="sm"
            variant="secondary"
            style={{ flex: 1 }}
            disabled={recordSettlement.isPending}
            onPress={confirm}
          />
          {!iOwe ? (
            <Button
              label={t("payments.request")}
              size="sm"
              style={{ flex: 1 }}
              onPress={() => {
                if (ensurePro()) setAsking(true);
              }}
            />
          ) : canSwish ? (
            <Button
              label={t("expenses.swish")}
              size="sm"
              style={{ flex: 1 }}
              disabled={recordSettlement.isPending}
              onPress={() => {
                if (!ensurePro()) return;
                if (savedNumber) openSwish(savedNumber);
                else setAskNumber(true);
              }}
            />
          ) : null}
        </View>
      )}
      {asking && userId ? (
        <PaymentRequestSheet
          visible
          onClose={() => setAsking(false)}
          userId={userId}
          people={[rest.from]}
          debtParts={rest.parts}
        />
      ) : null}
      {askNumber ? (
        <SwishNumberSheet
          visible
          onClose={() => setAskNumber(false)}
          name={restName}
          sum={money(rest.amount)}
          onPay={openSwish}
        />
      ) : null}
    </View>
  );
}
