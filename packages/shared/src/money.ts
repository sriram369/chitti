/** Amounts are whole numbers of a currency's smallest unit, so 12.50 USD is 1250. */

/** How many digits follow the decimal point: 2 for USD, 0 for JPY, 3 for KWD. */
export function currencyDigits(currency: string): number {
  try {
    return (
      new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

/** Reads `1250`, `1,250.50` and `1.250,50`. Null for anything that is not clearly one amount. */
export function parseMoney(text: string, currency: string): number | null {
  const value = text.replace(/[\s'’]/gu, "");
  const digits = currencyDigits(currency);
  const parts =
    /^(?<whole>\d+|\d{1,3}(?:(?<group>[.,])\d{3})(?:\k<group>\d{3})*)(?:(?<point>[.,])(?<fraction>\d+))?$/u.exec(
      value,
    )?.groups;
  if (parts === undefined) return null;
  const { whole = "", group, point, fraction = "" } = parts;
  if (point !== undefined && point === group) return null;
  // In 1,250 the comma groups thousands. Only a point can start three decimals.
  const grouped = fraction.length === 3 && group === undefined && (digits < 3 || point === ",");
  if (grouped && whole.length <= 3) return finite(`${whole}${fraction}${"0".repeat(digits)}`);
  if (fraction.length > digits) return null;
  return finite(`${whole.replace(/[.,]/gu, "")}${fraction.padEnd(digits, "0")}`);
}

const finite = (digits: string) => {
  const amount = Number(digits);
  return Number.isSafeInteger(amount) ? amount : null;
};

/** The amount as people type it, such as `1250.50`. */
export function plainMoney(amount: number, currency: string): string {
  const digits = currencyDigits(currency);
  return (amount / 10 ** digits).toFixed(digits);
}

export function formatMoney(amount: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(
    amount / 10 ** currencyDigits(currency),
  );
}
