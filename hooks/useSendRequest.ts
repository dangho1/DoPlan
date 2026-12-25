import { showToast } from "@/components/ui";
import { isNotInstalled, toPartsColumn, useRequestPayment } from "@/hooks/queries/useExpenses";
import { useUserProfile } from "@/hooks/queries/useUserProfile";
import { getCountry } from "@/lib/country";
import { formatMoney } from "@/lib/currency";
import { getLocale, useLanguage } from "@/lib/i18n";
import { isOffline } from "@/lib/network";
import { usesSwish } from "@/lib/paymentMethod";
import type { ChildPart } from "@/lib/settleUp";
import { swishNumber } from "@/lib/swish";
import { Alert } from "react-native";

type Request = {
  people: readonly { userId: string; name: string }[];
  /** What each of them pays. */
  amounts: Record<string, number>;
  currency: string;
  /** What it is for. */
  note: string;
  /** Only those everyone who is asked shares. */
  childIds: string[];
  childNames: string;
  conversationId?: string;
  /** What a debt is for each child, when it is about several. */
  parts?: ChildPart[];
  /** When it is new and has to be added to Expenses too. */
  expense?: {
    amount: number;
    date: string;
    sharedWith: string[];
    weights?: Record<string, number>;
    category?: string;
    receipts: string[];
  };
};

/** Asks one or several for money: the same for a debt and for something new. */
export function useSendRequest(userId: string) {
  const { t } = useLanguage();
  const { data: profile } = useUserProfile(userId);
  const request = useRequestPayment();

  const send = (
    { people, amounts, currency, note, childIds, childNames, conversationId, parts, expense }: Request,
    onSent: () => void,
  ) => {
    if (isOffline()) {
      Alert.alert(t("offline.needsInternet"), t("offline.needsInternetBody"));
      return;
    }
    const total =
      people.reduce((sum, { userId: id }) => sum + Math.round(amounts[id] * 100), 0) / 100;
    // From My details. Without it, whoever pays fills it in when they open Swish.
    const number =
      usesSwish(getCountry()) && currency === "SEK"
        ? swishNumber(profile?.phone_number, true)
        : null;
    request.mutate(
      {
        receipts: expense?.receipts,
        category: expense?.category,
        args: {
          p_from: people[0].userId,
          ...(people.length > 1 ? { p_people: amounts } : {}),
          p_amount: total,
          p_currency: currency,
          p_message: [
            t("payments.message", {
              name: people.map(({ name }) => name).join(", "),
              amount: formatMoney(total, currency, getLocale()),
            }),
            note,
            childNames,
          ]
            .filter(Boolean)
            .join(" · "),
          p_note: note || undefined,
          p_children: childIds.length > 0 ? childIds : undefined,
          ...(parts && parts.length > 1 ? { p_child_parts: toPartsColumn(parts) } : {}),
          p_conversation: conversationId,
          p_swish_number: number ?? undefined,
          ...(expense
            ? {
                p_expense_amount: expense.amount,
                p_shared_with: expense.sharedWith,
                p_share_weights: expense.weights,
                p_payer_name: profile?.display_name || t("child.guardian"),
                p_date: expense.date,
              }
            : {}),
        },
      },
      {
        onSuccess: (saved) => {
          showToast(
            t("payments.requestSent", {
              name:
                people.length > 1
                  ? t("payments.people", { count: `${people.length}` })
                  : people[0].name,
            }),
          );
          onSent();
          if (!saved) Alert.alert(t("expenses.receiptFailed"), t("payments.receiptLater"));
        },
        onError: (cause) =>
          isNotInstalled(cause)
            ? Alert.alert(t("payments.notReady"), t("inbox.reminderUnavailableBody"))
            : Alert.alert(t("payments.requestFailed"), t("common.tryAgain")),
      },
    );
  };

  return { send, sending: request.isPending };
}
