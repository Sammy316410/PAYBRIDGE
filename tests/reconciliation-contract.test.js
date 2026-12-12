import test from "node:test";
import assert from "node:assert/strict";
import { normaliseProviderSnapshot, reconcilePaymentSnapshot, summariseReconciliation } from "../src/lib/reconciliation/reconciliation-contract.js";

const intent = { reference: "pb_ref_123", currencyCode: "NGN", amountMinor: "125000", status: "paid" };
const provider = { reference: "pb_ref_123", currencyCode: "NGN", amountMinor: "125000", status: "success", transactionId: "ps_1001" };
const ledger = { status: "posted", amountMinor: "125000" };

test("normalises authoritative provider snapshots without floating point amounts", () => {
  assert.deepEqual(normaliseProviderSnapshot(provider), {
    reference: "pb_ref_123", currencyCode: "NGN", amountMinor: "125000",
    status: "success", transactionId: "ps_1001"
  });
  assert.throws(() => normaliseProviderSnapshot({ ...provider, amountMinor: "1250.00" }), /integer minor units/);
});

test("a successful provider payment is not matched until its ledger is posted", () => {
  assert.equal(reconcilePaymentSnapshot({ intent, provider, ledger: null }).finding, "ledger_missing");
  assert.equal(reconcilePaymentSnapshot({ intent, provider, ledger: { status: "pending", amountMinor: "125000" } }).finding, "ledger_unposted");
  assert.equal(reconcilePaymentSnapshot({ intent, provider, ledger }).finding, "matched");
});

test("detects amount, currency and provider/local status mismatches", () => {
  assert.equal(reconcilePaymentSnapshot({ intent, provider: { ...provider, amountMinor: "124999" }, ledger }).finding, "amount_mismatch");
  assert.equal(reconcilePaymentSnapshot({ intent, provider: { ...provider, currencyCode: "USD" }, ledger }).finding, "currency_mismatch");
  assert.equal(reconcilePaymentSnapshot({ intent, provider: { ...provider, status: "failed" }, ledger }).finding, "status_mismatch");
});

test("detects missing provider records and unknown provider states", () => {
  assert.equal(reconcilePaymentSnapshot({ intent, provider: null }).finding, "missing_provider_record");
  assert.equal(reconcilePaymentSnapshot({ intent: null, provider }).finding, "missing_local_intent");
  assert.equal(reconcilePaymentSnapshot({ intent, provider: { ...provider, status: "processing" }, ledger }).finding, "verification_unavailable");
});

test("summarises matched and exception findings", () => {
  assert.deepEqual(summariseReconciliation([{ finding: "matched" }, { finding: "ledger_missing" }]), {
    total: 2, matched: 1, exceptions: 1, byFinding: { matched: 1, ledger_missing: 1 }
  });
});
