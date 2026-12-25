/**
 * What the app can open to pay with, by country. A country that is not here has
 * no way to pay from the app: costs, debts and "I have paid" work without it.
 *
 * MobilePay (DK, FI) and Vipps (NO) only document payments to companies with an
 * agreement, not a link to a private person with the amount filled in.
 */
const PAYMENT_METHODS: Partial<Record<string, "swish">> = {
  SE: "swish",
};

export const getPaymentMethod = (country: string | null): "swish" | null =>
  (country && PAYMENT_METHODS[country]) || null;

/** Swish only moves Swedish kronor between people in Sweden. */
export const usesSwish = (country: string | null) => getPaymentMethod(country) === "swish";
