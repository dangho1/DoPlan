import { CurrencyChips } from "@/components/payments/CurrencyChips";
import { AppText, Button, Chip, Field, Segmented, Sheet, showToast } from "@/components/ui";
import { useChildGuardians } from "@/hooks/queries/useChildInvites";
import { useChildren } from "@/hooks/queries/useChildren";
import { isNotInstalled, useRequestPayment, useUpdateCurrency } from "@/hooks/queries/useExpenses";
import { useUpdateUserProfile, useUserProfile } from "@/hooks/queries/useUserProfile";
import { useChildBalances } from "@/hooks/useChildBalances";
import { useTheme } from "@/hooks/useTheme";
import { formatLocalDateKey } from "@/lib/calendar/utils";
import { commonCurrency, currencyForRegion, formatMoney, type CurrencyCode } from "@/lib/currency";
import { getLocale, useLanguage } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import { getRegion } from "@/lib/region";
import { getOpenPayments, getRest, parseAmount } from "@/lib/settleUp";
import { useSubscription } from "@/lib/subscription";
import { swishNumber } from "@/lib/swish";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Alert, Pressable, View } from "react-native";

type Person = { userId: string; name: string };

/**
 * Asks someone for money. In a chat it is about something new, which is also
 * added to Expenses, or about what they already owe. From Expenses it is only
 * about what they owe.
 */
export function PaymentRequestSheet({
  visible,
  onClose,
  userId,
  people,
  conversationId,
  debtFor,
}: {
  visible: boolean;
  onClose: () => void;
  userId: string;
  /** Who can be asked. */
  people: Person[];
  conversationId?: string;
  /** The child whose debt it is about. */
  debtFor?: string;
}) {
  const { t } = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const router = useRouter();
  const { isPro, isLoading: checkingPro } = useSubscription();
  const { data: children = [] } = useChildren(userId);
  const { data: guardians = {} } = useChildGuardians(children.map((child) => child.id));
  const { data: profile } = useUserProfile(userId);
  const updateProfile = useUpdateUserProfile(userId);
  const request = useRequestPayment();

  const [personId, setPersonId] = useState<string | null>(people.length === 1 ? people[0].userId : null);
  const [chosen, setChosen] = useState<string[] | null>(debtFor ? [debtFor] : null);
  const [currencyOpen, setCurrencyOpen] = useState(false);
  /** Without a child there is nothing to remember it on. */
  const [ownCurrency, setOwnCurrency] = useState<CurrencyCode | null>(null);
  const updateCurrency = useUpdateCurrency();
  const [aboutDebt, setAboutDebt] = useState(!!debtFor);
  const [what, setWhat] = useState("");
  const [amount, setAmount] = useState<string | null>(null);
  const [split, setSplit] = useState<"half" | "whole">("half");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);

  const person = people.find((item) => item.userId === personId);
  const shared = children.filter((child) =>
    guardians[child.id]?.some((guardian) => guardian.userId === personId),
  );
  // Most of what they pay each other is about a child, so one is chosen from the start.
  const about = chosen
    ? shared.filter((child) => chosen.includes(child.id))
    : shared.slice(0, 1);
  const childIds = about.map((child) => child.id);
  const childNames = about.map((child) => child.name.trim()).join(", ");
  // What they owe is counted for each child.
  const childId = childIds.length === 1 ? childIds[0] : undefined;
  const { debts, payments } = useChildBalances(childId);
  const owed = debts.find(
    (item) => item.from.userId === personId && item.to.userId === userId,
  );
  const rest = owed && getRest(owed, getOpenPayments(payments, owed));
  const debt = rest && rest.amount > 0 ? rest : undefined;
  const settling = aboutDebt && !!debt;

  const region = getRegion();
  const common = about.length > 0 ? commonCurrency(about) : null;
  const currency = common ?? ownCurrency ?? currencyForRegion(region);
  const differ = about.length > 0 && !common;
  const money = (value: number) => formatMoney(value, currency, getLocale());
  const inSweden = region === "SE";
  const savedNumber = swishNumber(profile?.phone_number, inSweden);
  const askNumber = inSweden && !differ && currency === "SEK" && !!profile && !savedNumber;

  const total = settling && amount === null ? debt.amount : parseAmount(amount ?? "");
  const share =
    total === null || settling || about.length === 0 || split === "whole"
      ? total
      : Math.round(total * 50) / 100;

  const choose = (ids: string[]) => {
    setChosen(ids);
    setError(null);
  };

  const changeCurrency = (code: CurrencyCode) => {
    setError(null);
    if (about.length === 0) {
      setOwnCurrency(code);
      setCurrencyOpen(false);
      return;
    }
    updateCurrency.mutate(
      { childIds, currency: code },
      {
        onSuccess: () => setCurrencyOpen(false),
        onError: () => Alert.alert(t("expenses.currencyFailed"), t("common.tryAgain")),
      },
    );
  };

  const send = () => {
    if (!person) return setError(t("payments.needPerson"));
    if (!settling && !what.trim()) return setError(t("expenses.needDescription"));
    if (!share || !total) return setError(t("expenses.needAmount"));
    if (differ) {
      setCurrencyOpen(true);
      return setError(t("payments.currenciesDiffer"));
    }
    const number = askNumber ? swishNumber(phone, inSweden) : savedNumber;
    if (askNumber && phone.trim() && !number) return setError(t("payments.badNumber"));
    if (about.length > 0 && !isPro) {
      onClose();
      if (!checkingPro) router.push("/paywall");
      return;
    }
    if (isOffline()) {
      Alert.alert(t("offline.needsInternet"), t("offline.needsInternetBody"));
      return;
    }
    setError(null);
    const note = settling ? null : what.trim();
    request.mutate(
      {
        p_from: person.userId,
        p_amount: share,
        p_currency: currency,
        p_message: [
          t("payments.message", { name: person.name, amount: money(share) }),
          note,
          childNames,
        ]
          .filter(Boolean)
          .join(" · "),
        p_note: note ?? undefined,
        p_children: about.length > 0 ? childIds : undefined,
        p_conversation: conversationId,
        p_swish_number: (currency === "SEK" && number) || undefined,
        ...(about.length > 0 && !settling
          ? {
              p_expense_amount: total,
              p_shared_with: split === "whole" ? [person.userId] : [userId, person.userId],
              p_payer_name: profile?.display_name || t("child.guardian"),
              p_date: formatLocalDateKey(new Date()),
            }
          : {}),
      },
      {
        onSuccess: () => {
          // Next time there is nothing to fill in.
          if (askNumber && number && !profile?.phone_number) {
            updateProfile.mutate({ phone_number: phone.trim() });
          }
          showToast(t("payments.requestSent", { name: person.name }));
          onClose();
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
    <AppText variant="label" tone="secondary" style={{ marginBottom: 6 }}>
      {text}
    </AppText>
  );

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={t("payments.request")}
      subtitle={debtFor ? [person?.name, childNames].filter(Boolean).join(" · ") : undefined}
      footer={
        <Button
          label={
            person && share
              ? t("payments.askFor", { name: person.name, amount: money(share) })
              : t("payments.send")
          }
          loading={request.isPending}
          onPress={send}
        />
      }
    >
      {people.length > 1 ? (
        <View style={{ marginBottom: spacing.lg }}>
          {label(t("payments.who"))}
          <View style={chips}>
            {people.map((item) => (
              <Chip
                key={item.userId}
                label={item.name}
                selected={item.userId === personId}
                onPress={() => {
                  setPersonId(item.userId);
                  setError(null);
                }}
              />
            ))}
          </View>
        </View>
      ) : null}

      {!debtFor && shared.length > 0 ? (
        <View style={{ marginBottom: spacing.lg }}>
          {label(t("payments.child"))}
          <View style={chips}>
            {shared.length > 1 ? (
              <Chip
                label={t("calendar.allChildren")}
                selected={about.length === shared.length}
                onPress={() =>
                  choose(about.length === shared.length ? [] : shared.map(({ id }) => id))
                }
              />
            ) : null}
            {shared.map(({ id, name }) => (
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

      {!debtFor && debt ? (
        <View style={{ marginBottom: spacing.lg }}>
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
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: spacing.sm }}>
        <Field
          label={t("payments.amount")}
          containerStyle={{ flex: 1 }}
          value={amount ?? (settling ? String(debt.amount) : "")}
          onChangeText={(value) => {
            setAmount(value);
            setError(null);
          }}
          placeholder="0"
          keyboardType="decimal-pad"
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t("expenses.changeCurrency")}, ${differ ? t("settings.currencyDiffers") : currency}`}
          accessibilityState={{ expanded: currencyOpen }}
          onPress={() => setCurrencyOpen((open) => !open)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            height: 50,
            paddingHorizontal: spacing.lg,
            marginBottom: spacing.lg,
            borderRadius: radius.md,
            backgroundColor: colors.primarySoft,
          }}
        >
          <AppText variant="callout" weight="600" tone="primary">
            {differ ? t("settings.currencyDiffers") : currency}
          </AppText>
          <Ionicons
            name={currencyOpen ? "chevron-up" : "chevron-down"}
            size={16}
            color={colors.primary}
          />
        </Pressable>
      </View>
      {currencyOpen ? (
        <View
          pointerEvents={updateCurrency.isPending ? "none" : "auto"}
          style={{
            gap: spacing.sm,
            marginBottom: spacing.lg,
            opacity: updateCurrency.isPending ? 0.5 : 1,
          }}
        >
          <CurrencyChips value={differ ? null : currency} onChange={changeCurrency} />
          {about.length > 0 ? (
            <AppText variant="caption" tone="secondary">
              {t("payments.currencyFor", { children: childNames })}
            </AppText>
          ) : null}
        </View>
      ) : null}

      {about.length > 0 && !settling && person ? (
        <View style={{ marginBottom: spacing.lg }}>
          {label(t("payments.pays", { name: person.name }))}
          <Segmented
            options={[
              { value: "half", label: t("payments.half") },
              { value: "whole", label: t("payments.whole") },
            ]}
            value={split}
            onChange={setSplit}
            compact
          />
        </View>
      ) : null}

      {askNumber ? (
        <Field
          label={t("payments.myNumber")}
          hint={t("payments.myNumberHint")}
          value={phone}
          onChangeText={(value) => {
            setPhone(value);
            setError(null);
          }}
          placeholder="070 123 45 67"
          keyboardType="phone-pad"
        />
      ) : null}
      {!currencyOpen && (differ || (inSweden && currency !== "SEK")) ? (
        <AppText
          variant="caption"
          tone="primary"
          accessibilityRole="button"
          onPress={() => setCurrencyOpen(true)}
          style={{ marginBottom: spacing.xs }}
        >
          {t(differ ? "payments.currenciesDiffer" : "expenses.swishOnlySek")}
        </AppText>
      ) : null}
      {about.length > 0 && !settling ? (
        <AppText variant="caption" tone="secondary">
          {t(about.length > 1 ? "payments.splitInExpenses" : "payments.alsoInExpenses")}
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
