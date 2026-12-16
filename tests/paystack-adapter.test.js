import test from "node:test";
import assert from "node:assert/strict";
import {
  buildPaystackInitializePayload,
  evaluatePaystackVerification,
  parseFiatAmountToMinor
} from "../supabase/functions/_shared/paystack.js";

test("converts fiat amounts to exact minor units", () => {
  assert.equal(parseFiatAmountToMinor("125.50", "NGN"), "12550");
  assert.equal(parseFiatAmountToMinor("10", "USD"), "1000");
  assert.equal(parseFiatAmountToMinor("1.25", "GHS"), "125");
});

test("rejects unsupported currencies and invalid precision", () => {
  assert.throws(() => parseFiatAmountToMinor("1.00", "JPY"), /not enabled/);
  assert.throws(() => parseFiatAmountToMinor("1.001", "NGN"), /decimal places/);
  assert.throws(() => parseFiatAmountToMinor("1e3", "NGN"), /positive decimal/);
  assert.throws(() => parseFiatAmountToMinor("0", "NGN"), /greater than zero/);
});

test("builds a provider checkout payload without accepting unsafe references", () => {
  assert.deepEqual(buildPaystackInitializePayload({
    email: "customer@example.com", amountMinor: "25000", currencyCode: "NGN",
    reference: "PB-12345678"
  }), {
    email: "customer@example.com", amount: "25000", currency: "NGN", reference: "PB-12345678"
  });
  assert.throws(() => buildPaystackInitializePayload({
    email: "not-an-email", amountMinor: "25000", currencyCode: "NGN", reference: "PB-12345678"
  }), /valid customer email/);
});

test("accepts only authoritative success with exact reference, currency and amount", () => {
  const intent = { reference: "PB-12345678", currency_code: "NGN", amount_minor: "25000" };
  assert.deepEqual(evaluatePaystackVerification({
    status: "success", reference: "PB-12345678", currency: "NGN", amount: 25000
  }, intent), { accepted: true, reasons: [] });
  assert.equal(evaluatePaystackVerification({
    status: "success", reference: "PB-12345678", currency: "USD", amount: 25000
  }, intent).accepted, false);
  assert.equal(evaluatePaystackVerification({
    status: "success", reference: "PB-12345678", currency: "NGN", amount: 24999
  }, intent).accepted, false);
  assert.equal(evaluatePaystackVerification({
    status: "pending", reference: "PB-12345678", currency: "NGN", amount: 25000
  }, intent).accepted, false);
});

import {
  getPaystackWebhookRetryDelaySeconds,
  isPaystackWebhookRetryExhausted,
  resolvePaystackIntentStatus
} from "../supabase/functions/_shared/paystack.js";

test("rejects each provider-verification mismatch independently", () => {
  const intent = { reference: "PB-12345678", currency_code: "NGN", amount_minor: "25000" };
  const wrongReference = evaluatePaystackVerification({
    status: "success", reference: "PB-OTHER123", currency: "NGN", amount: 25000
  }, intent);
  assert.equal(wrongReference.accepted, false);
  assert.deepEqual(wrongReference.reasons, ["reference_mismatch"]);

  const wrongCurrency = evaluatePaystackVerification({
    status: "success", reference: "PB-12345678", currency: "GHS", amount: 25000
  }, intent);
  assert.equal(wrongCurrency.accepted, false);
  assert.deepEqual(wrongCurrency.reasons, ["currency_mismatch"]);

  const wrongAmount = evaluatePaystackVerification({
    status: "success", reference: "PB-12345678", currency: "NGN", amount: 25001
  }, intent);
  assert.equal(wrongAmount.accepted, false);
  assert.deepEqual(wrongAmount.reasons, ["amount_mismatch"]);
});

test("rejects malformed, unsafe and missing provider amounts", () => {
  const intent = { reference: "PB-12345678", currency_code: "NGN", amount_minor: "25000" };
  for (const amount of [0, -1, 25000.5, "025000", "2.5e4", "9007199254740992", null, undefined]) {
    const result = evaluatePaystackVerification({
      status: "success", reference: "PB-12345678", currency: "NGN", amount
    }, intent);
    assert.equal(result.accepted, false, "must reject provider amount: " + String(amount));
    assert.ok(result.reasons.includes("amount_mismatch"));
  }
});

test("keeps abandoned checkout non-failed and routes provider success mismatch to review", () => {
  assert.deepEqual(resolvePaystackIntentStatus("abandoned", "pending", false), {
    status: "pending", outcome: "checkout_not_completed", terminal: true
  });
  assert.deepEqual(resolvePaystackIntentStatus("success", "pending", false), {
    status: "review", outcome: "payment_requires_review", terminal: true
  });
  assert.deepEqual(resolvePaystackIntentStatus("failed", "pending", false), {
    status: "failed", outcome: "payment_failed", terminal: true
  });
});

test("webhook retry delay is exponential, capped and rejects invalid attempts", () => {
  assert.deepEqual([1, 2, 3, 4, 5].map(getPaystackWebhookRetryDelaySeconds), [30, 60, 120, 240, 480]);
  assert.equal(getPaystackWebhookRetryDelaySeconds(8), 3600);
  assert.equal(getPaystackWebhookRetryDelaySeconds(20), 3600);
  for (const value of [0, -1, 1.5, NaN, Infinity]) {
    assert.throws(() => getPaystackWebhookRetryDelaySeconds(value));
  }
});

test("webhook retry exhaustion is bounded and validates its limits", () => {
  assert.equal(isPaystackWebhookRetryExhausted(7), false);
  assert.equal(isPaystackWebhookRetryExhausted(8), true);
  assert.equal(isPaystackWebhookRetryExhausted(3, 3), true);
  assert.throws(() => isPaystackWebhookRetryExhausted(0));
  assert.throws(() => isPaystackWebhookRetryExhausted(1, 0));
});
