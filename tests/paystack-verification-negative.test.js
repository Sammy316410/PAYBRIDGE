import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluatePaystackVerification,
  resolvePaystackIntentStatus
} from "../supabase/functions/_shared/paystack.js";

const intent = {
  reference: "PB-VERIFY-123456",
  currency_code: "NGN",
  amount_minor: "25000"
};

const successful = {
  status: "success",
  reference: "PB-VERIFY-123456",
  currency: "NGN",
  amount: 25000
};

test("Paystack verification accepts only an exact provider match", () => {
  assert.deepEqual(evaluatePaystackVerification(successful, intent), {
    accepted: true,
    reasons: []
  });
});

test("Paystack verification rejects both underpayment and overpayment", () => {
  const underpaid = evaluatePaystackVerification({ ...successful, amount: 24999 }, intent);
  const overpaid = evaluatePaystackVerification({ ...successful, amount: 25001 }, intent);

  assert.equal(underpaid.accepted, false);
  assert.deepEqual(underpaid.reasons, ["amount_mismatch"]);
  assert.equal(overpaid.accepted, false);
  assert.deepEqual(overpaid.reasons, ["amount_mismatch"]);
});

test("Paystack verification rejects mismatched reference and currency", () => {
  const result = evaluatePaystackVerification({
    ...successful,
    reference: "PB-WRONG-123456",
    currency: "USD"
  }, intent);

  assert.equal(result.accepted, false);
  assert.ok(result.reasons.includes("reference_mismatch"));
  assert.ok(result.reasons.includes("currency_mismatch"));
});

test("Paystack verification rejects non-success provider states", () => {
  for (const status of ["pending", "ongoing", "processing", "failed", "abandoned"]) {
    const result = evaluatePaystackVerification({ ...successful, status }, intent);
    assert.equal(result.accepted, false, status);
    assert.ok(result.reasons.includes("provider_transaction_not_successful"), status);
  }
});

test("Paystack verification rejects unsafe, fractional, zero and missing minor-unit amounts", () => {
  for (const amount of [24999.5, Number.MAX_SAFE_INTEGER + 1, 0, null, "25,000"]) {
    const result = evaluatePaystackVerification({ ...successful, amount }, intent);
    assert.equal(result.accepted, false, String(amount));
    assert.ok(result.reasons.includes("amount_mismatch"), String(amount));
  }
});

test("Paystack verification rejects unsafe integer strings even when the intent matches", () => {
  const unsafe = String(BigInt(Number.MAX_SAFE_INTEGER) + 1n);
  const result = evaluatePaystackVerification(
    { ...successful, amount: unsafe },
    { ...intent, amount_minor: unsafe }
  );
  assert.equal(result.accepted, false);
  assert.deepEqual(result.reasons, ["amount_mismatch"]);
});

test("a provider success with an exact amount, reference and currency resolves to paid", () => {
  assert.deepEqual(
    resolvePaystackIntentStatus("success", "pending", true),
    { status: "paid", outcome: "payment_verified", terminal: true }
  );
});

test("a provider success with an amount mismatch resolves to review, never paid", () => {
  const evaluation = evaluatePaystackVerification({ ...successful, amount: 25001 }, intent);
  assert.equal(evaluation.accepted, false);
  assert.deepEqual(
    resolvePaystackIntentStatus("success", "pending", evaluation.accepted),
    { status: "review", outcome: "payment_requires_review", terminal: true }
  );
});

test("failed provider payments become failed and terminal", () => {
  assert.deepEqual(resolvePaystackIntentStatus("failed", "pending"), {
    status: "failed",
    outcome: "payment_failed",
    terminal: true
  });
});

test("pending provider payments remain non-paid and recoverable", () => {
  assert.deepEqual(resolvePaystackIntentStatus("processing", "pending"), {
    status: "processing",
    outcome: "payment_processing",
    terminal: false
  });
});

test("abandoned checkout preserves the current intent state", () => {
  assert.deepEqual(resolvePaystackIntentStatus("abandoned", "pending"), {
    status: "pending",
    outcome: "checkout_not_completed",
    terminal: true
  });
});

test("unrecognised provider states preserve the current state without marking paid", () => {
  assert.deepEqual(resolvePaystackIntentStatus("provider-new-state", "pending"), {
    status: "pending",
    outcome: "provider_status_unrecognised",
    terminal: false
  });
});
