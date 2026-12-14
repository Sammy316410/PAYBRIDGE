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
  const expectedAmount = String(intent?.amount_minor || "");
  try {
    const value = providerData?.amount;
    if (Number.isSafeInteger(value) && value > 0) {
      receivedAmount = String(value);
    } else if (typeof value === "string" && /^[1-9]\\d*$/.test(value)) {
      const parsed = BigInt(value);
      if (parsed <= BigInt(Number.MAX_SAFE_INTEGER)) receivedAmount = parsed.toString();
    }
    // Treat the stored intent amount as untrusted input too. Both values must
    // be positive integer minor units within JavaScript's exact integer range.
    if (!/^[1-9]\\d*$/.test(expectedAmount) ||
        BigInt(expectedAmount) > BigInt(Number.MAX_SAFE_INTEGER)) {
      receivedAmount = "";
    }
  } catch {
    receivedAmount = "";
  }
  if (!receivedAmount || receivedAmount !== expectedAmount) reasons.push("amount_mismatch");
  return Object.freeze({ accepted: reasons.length === 0, reasons });
}

export function parsePaystackSignatureHeader(header) {
  const fields = String(header || "").split(",").map(value => value.trim());
  const timestampField = fields.find(value => value.startsWith("t="));
  const timestamp = timestampField ? timestampField.slice(2) : "";
  const signatures = fields.filter(value => value.startsWith("v1=")).map(value => {
    const raw = value.slice(3);
    const separator = raw.indexOf(":");
    return separator >= 0 ? raw.slice(separator + 1) : raw;
  });
  if (!/^\d{10}$/.test(timestamp) || signatures.length === 0 ||
      signatures.some(value => !/^[0-9a-f]{128}$/.test(value))) return null;
  return Object.freeze({ timestamp: Number(timestamp), signatures });
}

export function isPaystackTimestampFresh(timestamp, nowSeconds = Math.floor(Date.now() / 1000)) {
  return Number.isInteger(timestamp) && Math.abs(nowSeconds - timestamp) <= 300;
}

export function constantTimeHexEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" ||
      !/^[0-9a-f]{128}$/.test(left) || !/^[0-9a-f]{128}$/.test(right)) return false;
  let difference = 0;
  for (let index = 0; index < 128; index++) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

async function hmacSha512Hex(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-512" }, false, ["sign"]
  );
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
  return [...signature].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export async function verifyPaystackWebhookSignature({
  rawBody,
  paystackSignature,
  legacySignature,
  signingSecret,
  secretKey,
  nowSeconds = Math.floor(Date.now() / 1000)
}) {
  const body = rawBody instanceof Uint8Array ? rawBody : new TextEncoder().encode(String(rawBody ?? ""));
  if (signingSecret && paystackSignature) {
    const parsed = parsePaystackSignatureHeader(paystackSignature);
    if (!parsed || !isPaystackTimestampFresh(parsed.timestamp, nowSeconds)) return false;
    const prefix = new TextEncoder().encode(String(parsed.timestamp) + ".");
    const signed = new Uint8Array(prefix.length + body.length);
    signed.set(prefix);
    signed.set(body, prefix.length);
    const expected = await hmacSha512Hex(signingSecret, signed);
    return parsed.signatures.some(signature => constantTimeHexEqual(expected, signature));
  }
  if (secretKey && legacySignature && /^[0-9a-f]{128}$/.test(legacySignature)) {
    const expected = await hmacSha512Hex(secretKey, body);
    return constantTimeHexEqual(expected, legacySignature);
  }
  return false;
}

/**
 * Keep non-final checkout states usable. Paystack's "abandoned" means the
 * customer did not complete checkout; it is not a failed payment.
 */
export function resolvePaystackIntentStatus(providerStatus, currentStatus, accepted = false) {
  if (accepted) return Object.freeze({ status: "paid", outcome: "payment_verified", terminal: true });
  const status = String(providerStatus || "").trim().toLowerCase();
  if (status === "success") return Object.freeze({ status: "review", outcome: "payment_requires_review", terminal: true });
  if (status === "failed") return Object.freeze({ status: "failed", outcome: "payment_failed", terminal: true });
  if (["pending", "ongoing", "processing"].includes(status)) {
    return Object.freeze({ status: "processing", outcome: "payment_processing", terminal: false });
  }
  if (status === "abandoned") {
    return Object.freeze({ status: String(currentStatus || "pending"), outcome: "checkout_not_completed", terminal: true });
  }
  return Object.freeze({ status: String(currentStatus || "unknown"), outcome: "provider_status_unrecognised", terminal: false });
}

/** Exponential retry delay for durable webhook processing, capped at one hour. */
export function getPaystackWebhookRetryDelaySeconds(attempts) {
  const count = Number(attempts);
  if (!Number.isSafeInteger(count) || count < 1) throw new Error("Webhook attempt count must be a positive integer.");
  return Math.min(3600, 30 * (2 ** Math.min(count - 1, 7)));
}

/** Stop retrying a webhook after a bounded number of attempts. */
export function isPaystackWebhookRetryExhausted(attempts, maxAttempts = 8) {
  const count = Number(attempts);
  const maximum = Number(maxAttempts);
  if (!Number.isSafeInteger(count) || count < 1 || !Number.isSafeInteger(maximum) || maximum < 1) {
    throw new Error("Webhook attempt limits must be positive integers.");
  }
  return count >= maximum;
}
