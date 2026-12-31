import { useTheme } from "@/hooks/useTheme";
import { useChildren } from "@/hooks/queries/useChildren";
import { isNotInstalled } from "@/hooks/queries/useExpenses";
import { getCountry } from "@/lib/country";
import { commonCurrency, currencyForRegion } from "@/lib/currency";
import { useLanguage } from "@/lib/i18n";
import { sharedCostId } from "@/lib/sharedCosts";
import { supabase } from "@/lib/supabase";
import type { Child } from "@/lib/types";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

/** The currencies I have costs in without a child, latest first. Null until shared_costs.sql has been run. */
async function fetchCurrencies(): Promise<string[] | null> {
  const [costs, recurring] = await Promise.all([
    supabase
      .from("expenses")
      .select("currency")
      .is("child_id", null)
      .order("date", { ascending: false }),
    supabase.from("recurring_expenses").select("currency").is("child_id", null).eq("is_active", true),
  ]);
  for (const { error } of [costs, recurring]) {
    if (isNotInstalled(error)) return null;
    if (error) throw error;
  }
  return [
    ...new Set([...(costs.data ?? []), ...(recurring.data ?? [])].flatMap(({ currency }) => currency ?? [])),
  ];
}

/** Costs that are not about a child, as something to list next to the children. */
export function useSharedCosts(userId: string | undefined) {
  const { t } = useLanguage();
  const { colors } = useTheme();
  const { data: children } = useChildren(userId);
  const { data: currencies } = useQuery({
    // With the costs, so that it is loaded again when they are.
    queryKey: ["expenses", "withoutChild", userId],
    queryFn: fetchCurrencies,
    enabled: !!userId,
    staleTime: 2 * 60 * 1000,
  });
  const name = t("expenses.withoutChild");
  const color = colors.primary;

  return useMemo(() => {
    const group = (currency: string): Child => ({
      id: sharedCostId(currency),
      name,
      color,
      currency,
      avatar_url: null,
      created_at: null,
      created_by: null,
      date_of_birth: null,
      packing_list: [],
      packing_once: {},
    });
    const own =
      currencies?.[0] ??
      (children?.length ? commonCurrency(children) : null) ??
      currencyForRegion(getCountry());
    return {
      canShareCosts: !!currencies,
      /** One for each currency there are costs in. */
      groups: (currencies ?? []).map(group),
      /** Where a new one goes. */
      newGroup: group(own),
    };
  }, [children, color, currencies, name]);
}
