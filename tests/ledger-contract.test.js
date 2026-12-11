import test from "node:test";
import assert from "node:assert/strict";
import { buildWebhookDedupeKey, canTransitionPaymentStatus, evaluateIdempotentReplay, validateBalancedLedgerTransaction } from "../src/lib/ledger/ledger-contract.js";

test("accepts a balanced same-currency double-entry transaction", () => {
  assert.deepEqual(validateBalancedLedgerTransaction([
    { accountId: "cash", direction: "debit", currencyCode: "NGN", amountMinor: "125000" },
    { accountId: "merchant-payable", direction: "credit", currencyCode: "NGN", amountMinor: "125000" }
  ]), { balanced: true, currencyCode: "NGN", debits: "125000", credits: "125000", entryCount: 2 });
});
test("rejects unbalanced, mixed-currency and invalid ledger entries", () => {
  assert.throws(() => validateBalancedLedgerTransaction([
    { accountId: "a", direction: "debit", currencyCode: "NGN", amountMinor: "100" },
    { accountId: "b", direction: "credit", currencyCode: "NGN", amountMinor: "99" }
  ]), /not balanced/);
  assert.throws(() => validateBalancedLedgerTransaction([
    { accountId: "a", direction: "debit", currencyCode: "NGN", amountMinor: "100" },
    { accountId: "b", direction: "credit", currencyCode: "USD", amountMinor: "100" }
  ]), /cannot mix currencies/);
  assert.throws(() => validateBalancedLedgerTransaction([
    { accountId: "a", direction: "debit", currencyCode: "NGN", amountMinor: "0" },
    { accountId: "b", direction: "credit", currencyCode: "NGN", amountMinor: "0" }
  ]), /positive integer/);
});
test("uses explicit safe payment status transitions", () => {
  assert.equal(canTransitionPaymentStatus("unknown", "paid"), true);
  assert.equal(canTransitionPaymentStatus("pending", "unknown"), true);
  assert.equal(canTransitionPaymentStatus("paid", "reconciled"), true);
  assert.equal(canTransitionPaymentStatus("failed", "paid"), false);
  assert.equal(canTransitionPaymentStatus("reconciled", "pending"), false);
});
test("webhook dedupe key is scoped by provider and environment", () => {
  assert.equal(buildWebhookDedupeKey("Paystack", "sandbox", "evt_123"), "paystack:sandbox:evt_123");
  assert.notEqual(buildWebhookDedupeKey("paystack", "sandbox", "evt_123"), buildWebhookDedupeKey("paystack", "live", "evt_123"));
  assert.throws(() => buildWebhookDedupeKey("paystack", "test", "evt_123"), /required/);
});
test("idempotent retries replay the original result but reject changed payloads", () => {
  assert.deepEqual(evaluateIdempotentReplay(null, "hash-a"), { action: "execute" });
  assert.deepEqual(evaluateIdempotentReplay({ requestHash: "hash-a", response: { id: "1" }, resourceId: "1" }, "hash-a"), {
    action: "replay", response: { id: "1" }, resourceId: "1"
  });
  assert.deepEqual(evaluateIdempotentReplay({ requestHash: "hash-a" }, "hash-b"), {
    action: "reject", reason: "idempotency_key_reused_with_different_request"
  });
});


import {
  constantTimeHexEqual,
  isPaystackTimestampFresh,
  parsePaystackSignatureHeader,
  verifyPaystackWebhookSignature
} from "../supabase/functions/_shared/paystack.js";
import { createHmac } from "node:crypto";
import { getPaystackWebhookRetryDelaySeconds, isPaystackWebhookRetryExhausted, resolvePaystackIntentStatus } from "../supabase/functions/_shared/paystack.js";

test("parses Paystack's versioned signature header and rejects malformed values", () => {
  const signature = "a".repeat(128);
  assert.deepEqual(parsePaystackSignatureHeader(`t=1760270400,v1=whk_key:${signature}`), {
    timestamp: 1760270400, signatures: [signature]
  });
  assert.equal(parsePaystackSignatureHeader("t=bad,v1=not-hex"), null);
  assert.equal(parsePaystackSignatureHeader("v1=" + signature), null);
});

test("enforces the five-minute Paystack webhook replay window", () => {
  assert.equal(isPaystackTimestampFresh(1000, 1300), true);
  assert.equal(isPaystackTimestampFresh(1000, 1301), false);
  assert.equal(isPaystackTimestampFresh(1000, 699), false);
});

test("constant-time signature comparator rejects malformed or unequal digests", () => {
  const signature = "a".repeat(128);
  assert.equal(constantTimeHexEqual(signature, signature), true);
  assert.equal(constantTimeHexEqual(signature, "b".repeat(128)), false);
  assert.equal(constantTimeHexEqual("bad", signature), false);
});

test("verifies Paystack timestamped raw-body signatures and rejects tampering", async () => {
  const secret = "whsec_test_signing_secret";
  const raw = '{"event":"charge.success","data":{"amount":12500}}';
  const timestamp = 1760270400;
  const digest = createHmac("sha512", secret).update(String(timestamp) + "." + raw).digest("hex");
  const header = `t=${timestamp},v1=whk_demo:${digest}`;
  assert.equal(await verifyPaystackWebhookSignature({
    rawBody: raw, paystackSignature: header, signingSecret: secret, nowSeconds: timestamp
  }), true);
  assert.equal(await verifyPaystackWebhookSignature({
    rawBody: raw + " ", paystackSignature: header, signingSecret: secret, nowSeconds: timestamp
  }), false);
  assert.equal(await verifyPaystackWebhookSignature({
    rawBody: raw, paystackSignature: header, signingSecret: secret, nowSeconds: timestamp + 301
  }), false);
});

test("verifies legacy Paystack signatures over the exact raw body", async () => {
  const secret = "sk_test_demo_secret";
  const raw = '{"event":"charge.success"}';
  const digest = createHmac("sha512", secret).update(raw).digest("hex");
  assert.equal(await verifyPaystackWebhookSignature({
    rawBody: raw, legacySignature: digest, secretKey: secret
  }), true);
  assert.equal(await verifyPaystackWebhookSignature({
    rawBody: raw + " ", legacySignature: digest, secretKey: secret
  }), false);
});


test("Paystack abandoned checkout remains usable and does not become failed", () => {
  assert.deepEqual(resolvePaystackIntentStatus("abandoned", "pending"), {
    status: "pending", outcome: "checkout_not_completed", terminal: true
  });
  assert.deepEqual(resolvePaystackIntentStatus("abandoned", "processing"), {
    status: "processing", outcome: "checkout_not_completed", terminal: true
  });
});

test("Paystack failed and successful-but-mismatched outcomes remain distinct", () => {
  assert.deepEqual(resolvePaystackIntentStatus("failed", "pending"), {
    status: "failed", outcome: "payment_failed", terminal: true
  });
  assert.deepEqual(resolvePaystackIntentStatus("success", "pending", false), {
    status: "review", outcome: "payment_requires_review", terminal: true
  });
  assert.deepEqual(resolvePaystackIntentStatus("success", "pending", true), {
    status: "paid", outcome: "payment_verified", terminal: true
  });
});

test("Paystack pending provider responses remain retryable processing states", () => {
  assert.deepEqual(resolvePaystackIntentStatus("ongoing", "pending"), {
    status: "processing", outcome: "payment_processing", terminal: false
  });
  assert.deepEqual(resolvePaystackIntentStatus("unrecognised", "pending"), {
    status: "pending", outcome: "provider_status_unrecognised", terminal: false
  });
});


test("Paystack webhook retries use bounded exponential backoff", () => {
  assert.equal(getPaystackWebhookRetryDelaySeconds(1), 30);
  assert.equal(getPaystackWebhookRetryDelaySeconds(2), 60);
  assert.equal(getPaystackWebhookRetryDelaySeconds(3), 120);
  assert.equal(getPaystackWebhookRetryDelaySeconds(7), 1920);
  assert.equal(getPaystackWebhookRetryDelaySeconds(8), 3600);
  assert.equal(getPaystackWebhookRetryDelaySeconds(100), 3600);
});

test("Paystack webhook retry policy rejects invalid attempt counts", () => {
  for (const attempts of [0, -1, 1.5, NaN, Infinity, "bad"]) {
    assert.throws(() => getPaystackWebhookRetryDelaySeconds(attempts));
  }
});

test("webhook retries stop after the configured maximum attempts", () => {
  assert.equal(isPaystackWebhookRetryExhausted(7), false);
  assert.equal(isPaystackWebhookRetryExhausted(8), true);
  assert.equal(isPaystackWebhookRetryExhausted(9), true);
  assert.equal(isPaystackWebhookRetryExhausted(7, 7), true);
  assert.throws(() => isPaystackWebhookRetryExhausted(0));
  assert.throws(() => isPaystackWebhookRetryExhausted(1, 0));
});
