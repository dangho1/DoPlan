import { perLabel, planCadence } from "@/lib/billing";
import { getLocale, useLanguage } from "@/lib/i18n";
import { useSubscription } from "@/lib/subscription";

/** What happens when the free trial ends, in words. Null when nothing will be paid. */
export function useTrialEnding(): string | null {
  const { t } = useLanguage();
  const { proStatus, packages } = useSubscription();
  const { active, inTrial, willRenew, expiresAt, productIdentifier } = proStatus;
  if (!active || !inTrial || !willRenew || !expiresAt) return null;

  const date = new Date(expiresAt).toLocaleDateString(getLocale(), {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const pkg = packages.find(({ product }) => product.identifier === productIdentifier);
  if (!pkg) return t("paywall.trialEnds", { date });
  const cadence = planCadence(pkg.packageType, pkg.product.subscriptionPeriod);
  return t("paywall.trialEndsPrice", {
    date,
    price: `${pkg.product.priceString} ${t(perLabel(cadence))}`,
  });
}
