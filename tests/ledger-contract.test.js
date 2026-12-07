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
