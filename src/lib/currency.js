export function currencyFractionDigits(currencyCode) {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: currencyCode }).resolvedOptions().maximumFractionDigits;
  } catch {
    return 2;
  }
}

export function fromMinorUnits(amountMinor, currencyCode) {
  const amount = Number(amountMinor);
  if (!Number.isFinite(amount)) return 0;
  return amount / (10 ** currencyFractionDigits(currencyCode));
}

export function formatCurrency(amount, currencyCode, locale = "en-US") {
  const digits = currencyFractionDigits(currencyCode);
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currencyCode,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  }).format(Number(amount));
}
