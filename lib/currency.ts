export const CURRENCIES = {
  SEK: { symbol: "kr", position: "suffix" },
  NOK: { symbol: "kr", position: "suffix" },
  DKK: { symbol: "kr", position: "suffix" },
  EUR: { symbol: "€", position: "prefix" },
  GBP: { symbol: "£", position: "prefix" },
  USD: { symbol: "$", position: "prefix" },
  AUD: { symbol: "A$", position: "prefix" },
  NZD: { symbol: "NZ$", position: "prefix" },
  CAD: { symbol: "CA$", position: "prefix" },
  CHF: { symbol: "CHF", position: "suffix" },
  PLN: { symbol: "zł", position: "suffix" },
} as const;

export type CurrencyCode = keyof typeof CURRENCIES;
export const CURRENCY_CODES = Object.keys(CURRENCIES) as CurrencyCode[];

/** What the database gives a child when nothing else is said. */
export const DEFAULT_CURRENCY: CurrencyCode = "SEK";

export const isCurrencyCode = (value: string | null | undefined): value is CurrencyCode =>
  !!value && value in CURRENCIES;

const EURO_REGIONS =
  "AD AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MC MT NL PT SI SK SM VA".split(" ");
const REGION_CURRENCIES: Record<string, CurrencyCode> = {
  SE: "SEK",
  NO: "NOK",
  DK: "DKK",
  GB: "GBP",
  US: "USD",
  AU: "AUD",
  NZ: "NZD",
  CA: "CAD",
  CH: "CHF",
  LI: "CHF",
  PL: "PLN",
};

/** The currency to start with in a country. It can always be changed. */
export function currencyForRegion(region: string | null): CurrencyCode {
  if (!region) return DEFAULT_CURRENCY;
  if (EURO_REGIONS.includes(region)) return "EUR";
  return REGION_CURRENCIES[region] ?? "USD";
}

export function formatMoney(value: number, currency: string | null | undefined, locale: string): string {
  const { symbol, position } = CURRENCIES[isCurrencyCode(currency) ? currency : DEFAULT_CURRENCY];
  const formatted = value.toLocaleString(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return position === "prefix" ? `${symbol}${formatted}` : `${formatted} ${symbol}`;
}

/** The currency these children have in common, or null when they differ. */
export function commonCurrency(
  children: readonly { currency?: string | null }[],
): CurrencyCode | null {
  const codes = new Set(
    children.map(({ currency }) => (isCurrencyCode(currency) ? currency : DEFAULT_CURRENCY)),
  );
  return codes.size === 1 ? [...codes][0] : null;
}
