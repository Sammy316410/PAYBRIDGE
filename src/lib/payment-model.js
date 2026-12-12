/**
 * PAYBRIDGE canonical payment foundation.
 * Currency display metadata does not imply transaction or settlement availability.
 */
export const FIAT_CURRENCIES = Object.freeze({
  NGN: { code: "NGN", name: "Nigerian naira", minorUnit: 2, display: true, transaction: false, settlement: false },
  USD: { code: "USD", name: "US dollar", minorUnit: 2, display: true, transaction: false, settlement: false },
  EUR: { code: "EUR", name: "Euro", minorUnit: 2, display: true, transaction: false, settlement: false },
  GBP: { code: "GBP", name: "Pound sterling", minorUnit: 2, display: true, transaction: false, settlement: false },
  CAD: { code: "CAD", name: "Canadian dollar", minorUnit: 2, display: true, transaction: false, settlement: false },
  AUD: { code: "AUD", name: "Australian dollar", minorUnit: 2, display: true, transaction: false, settlement: false },
  JPY: { code: "JPY", name: "Japanese yen", minorUnit: 0, display: true, transaction: false, settlement: false },
  KWD: { code: "KWD", name: "Kuwaiti dinar", minorUnit: 3, display: true, transaction: false, settlement: false },
  GHS: { code: "GHS", name: "Ghanaian cedi", minorUnit: 2, display: true, transaction: false, settlement: false },
  KES: { code: "KES", name: "Kenyan shilling", minorUnit: 2, display: true, transaction: false, settlement: false },
  ZAR: { code: "ZAR", name: "South African rand", minorUnit: 2, display: true, transaction: false, settlement: false },
  XOF: { code: "XOF", name: "West African CFA franc", minorUnit: 0, display: true, transaction: false, settlement: false },
  XAF: { code: "XAF", name: "Central African CFA franc", minorUnit: 0, display: true, transaction: false, settlement: false }
});
export const FIAT_RAIL_TYPES = Object.freeze(["fiat_card","fiat_bank_transfer","fiat_mobile_money","fiat_ussd","fiat_qr","fiat_open_banking"]);
export const DIGITAL_ASSET_RAIL_TYPES = Object.freeze(["crypto_wallet","provider_defined"]);
export const PAYMENT_STATES = Object.freeze(["created","pending","processing","unknown","review","underpaid","overpaid","paid","failed","expired","cancelled","reconciliation_pending","reconciled"]);
const AMOUNT_PATTERN = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;

export function parseAmountToMinorUnits(value, minorUnit) {
  if (!Number.isInteger(minorUnit) || minorUnit < 0 || minorUnit > 18) throw new Error("Invalid currency precision.");
  if (typeof value !== "string" && typeof value !== "number") throw new Error("Amount must be a decimal string or number.");
  const raw = String(value).trim();
  if (!AMOUNT_PATTERN.test(raw)) throw new Error("Enter a valid positive decimal amount.");
  const [whole, fraction = ""] = raw.split(".");
  if (fraction.length > minorUnit) throw new Error(`This currency supports at most ${minorUnit} decimal places.`);
  const scale = 10n ** BigInt(minorUnit);
  const paddedFraction = (fraction + "0".repeat(minorUnit)).slice(0, minorUnit);
  const minor = BigInt(whole) * scale + BigInt(paddedFraction || "0");
  if (minor <= 0n) throw new Error("Amount must be greater than zero.");
  return minor;
}

export function formatMinorUnits(minorUnits, currencyCode, locale = "en") {
  const currency = FIAT_CURRENCIES[String(currencyCode || "").toUpperCase()];
  if (!currency) throw new Error("Currency is not in the PAYBRIDGE display catalogue.");
  const value = typeof minorUnits === "bigint" ? minorUnits : BigInt(minorUnits);
  if (value < 0n) throw new Error("Minor units cannot be negative.");
  const scale = 10n ** BigInt(currency.minorUnit);
  const whole = value / scale;
  const fraction = value % scale;
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency", currency: currency.code,
    minimumFractionDigits: 0, maximumFractionDigits: 0
  });
  const parts = formatter.formatToParts(whole);
  if (currency.minorUnit === 0) return parts.map(part => part.value).join("");
  const decimal = new Intl.NumberFormat(locale).formatToParts(1.1).find(part => part.type === "decimal")?.value || ".";
  const lastNumericPart = parts.reduce((last, part, index) => ["integer", "group"].includes(part.type) ? index : last, -1);
  parts.splice(lastNumericPart + 1, 0, { type: "decimal", value: decimal }, {
    type: "fraction", value: fraction.toString().padStart(currency.minorUnit, "0")
  });
  return parts.map(part => part.value).join("");
}

export function getCurrencyCapability(currencyCode) {
  const code = String(currencyCode || "").trim().toUpperCase();
  const currency = FIAT_CURRENCIES[code];
  if (!currency) return { code, known: false, display: false, transaction: false, settlement: false };
  return { ...currency, known: true };
}

export function createPaymentIntent(input) {
  if (!input || typeof input !== "object") throw new Error("Payment intent input is required.");
  const amount = String(input.amount ?? "").trim();
  const railType = String(input.railType ?? "").trim().toLowerCase();
  const provider = input.provider ? String(input.provider).trim().toLowerCase() : null;
  const reference = String(input.reference ?? "").trim();
  const idempotencyKey = String(input.idempotencyKey ?? "").trim();
  if (!reference) throw new Error("A payment reference is required.");
  if (!idempotencyKey) throw new Error("An idempotency key is required.");
  if (![...FIAT_RAIL_TYPES, ...DIGITAL_ASSET_RAIL_TYPES].includes(railType)) throw new Error("Unsupported payment rail type.");
  if (FIAT_RAIL_TYPES.includes(railType)) {
    const currencyCode = String(input.currencyCode ?? "").trim().toUpperCase();
    const currency = FIAT_CURRENCIES[currencyCode];
    if (!currency) throw new Error("Currency is not in the PAYBRIDGE display catalogue.");
    const minorUnits = parseAmountToMinorUnits(amount, currency.minorUnit);
    return Object.freeze({
      reference, idempotencyKey, amount, amountMinor: minorUnits.toString(), currencyCode,
      assetCode: null, networkCode: null, railType, provider,
      settlementCurrency: input.settlementCurrency ? String(input.settlementCurrency).toUpperCase() : null,
      status: "created",
      capability: { display: true, transaction: currency.transaction, settlement: currency.settlement }
    });
  }
  const assetCode = String(input.assetCode ?? "").trim().toUpperCase();
  const networkCode = String(input.networkCode ?? "").trim().toLowerCase();
  if (!assetCode || !networkCode) throw new Error("Digital-asset payments require both an asset and a network.");
  const assetMatch = /^(?:0|[1-9]\d*)(?:\.(\d{1,18}))?$/.exec(amount);
  if (!assetMatch || BigInt(amount.replace(".", "")) <= 0n) throw new Error("Enter a valid positive digital-asset amount.");
  return Object.freeze({
    reference, idempotencyKey, amount, amountMinor: null, currencyCode: null, assetCode, networkCode,
    railType, provider, settlementCurrency: null, status: "created",
    capability: { display: true, transaction: false, settlement: false }
  });
}
