export const PAYSTACK_SANDBOX_CURRENCIES = Object.freeze({
  NGN: 2,
  USD: 2,
  GHS: 2,
  KES: 2,
  ZAR: 2
});

export function parseFiatAmountToMinor(value, currencyCode) {
  const currency = String(currencyCode || "").trim().toUpperCase();
  const precision = PAYSTACK_SANDBOX_CURRENCIES[currency];
  if (precision === undefined) throw new Error("Currency is not enabled for this Paystack sandbox route.");
  const input = String(value ?? "").trim();
  const match = /^(0|[1-9]\d*)(?:\.(\d+))?$/.exec(input);
  if (!match) throw new Error("Amount must be a positive decimal without exponent notation.");
  const fraction = match[2] || "";
  if (fraction.length > precision) throw new Error("Amount has more decimal places than the currency supports.");
  const minor = BigInt(match[1]) * (10n ** BigInt(precision)) + BigInt(fraction.padEnd(precision, "0") || "0");
  if (minor <= 0n) throw new Error("Amount must be greater than zero.");
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Amount exceeds the provider's safe transaction limit.");
  return minor.toString();
}

export function buildPaystackInitializePayload({ email, amountMinor, currencyCode, reference, callbackUrl }) {
  const customerEmail = String(email || "").trim().toLowerCase();
  const currency = String(currencyCode || "").trim().toUpperCase();
  const amount = String(amountMinor || "");
  const ref = String(reference || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) throw new Error("A valid customer email is required.");
  if (PAYSTACK_SANDBOX_CURRENCIES[currency] === undefined) throw new Error("Currency is not enabled for this Paystack sandbox route.");
  if (!/^[1-9]\d*$/.test(amount) || BigInt(amount) > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("Amount in minor units is invalid.");
  if (!/^[A-Za-z0-9.=\-]{8,100}$/.test(ref)) throw new Error("Payment reference is invalid.");
  const payload = { email: customerEmail, amount, currency, reference: ref };
  if (callbackUrl) payload.callback_url = String(callbackUrl);
  return payload;
}

export function evaluatePaystackVerification(providerData, intent) {
  const reasons = [];
  if (!providerData || providerData.status !== "success") reasons.push("provider_transaction_not_successful");
  if (String(providerData?.reference || "") !== String(intent?.reference || "")) reasons.push("reference_mismatch");
  if (String(providerData?.currency || "").toUpperCase() !== String(intent?.currency_code || "").toUpperCase()) reasons.push("currency_mismatch");
  let receivedAmount = "";
  try {
    const value = providerData?.amount;
    if (Number.isSafeInteger(value) && value > 0) receivedAmount = String(value);
    else if (typeof value === "string" && /^[1-9]\d*$/.test(value)) receivedAmount = value;
  } catch {}
  if (!receivedAmount || receivedAmount !== String(intent?.amount_minor || "")) reasons.push("amount_mismatch");
  return Object.freeze({ accepted: reasons.length === 0, reasons });
}
