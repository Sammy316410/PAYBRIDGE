import test from "node:test";
import assert from "node:assert/strict";
import { reconcilePaymentSnapshot } from "../src/lib/reconciliation/reconciliation-contract.js";

const intent = {
  reference: "PB-RECON-1001",
  amountMinor: "12500",
  currencyCode: "NGN",
  status: "paid"
};

const provider = {
  reference: "PB-RECON-1001",
  amountMinor: "12500",
  currencyCode: "NGN",
  status: "success"
};

const ledger = {
  status: "posted",
  amountMinor: "12500",
  currencyCode: "NGN"
};

test("provider reversal is an exception even when amount and reference match", () => {
  const result = reconcilePaymentSnapshot({
    intent,
    provider: { ...provider, status: "reversed" },
    ledger
  });
  assert.equal(result.finding, "manual_review");
  assert.equal(result.actionable, true);
  assert.ok(result.reasons.includes("provider_reports_reversal"));
});

test("provider refund is an exception and is never reported as a clean match", () => {
  const result = reconcilePaymentSnapshot({
    intent,
    provider: { ...provider, status: "refunded" },
    ledger
  });
  assert.equal(result.finding, "manual_review");
  assert.equal(result.actionable, true);
  assert.ok(result.reasons.includes("provider_reports_refund"));
});

test("successful provider payment requires ledger currency to match", () => {
  const result = reconcilePaymentSnapshot({
    intent,
    provider,
    ledger: { ...ledger, currencyCode: "USD" }
  });
  assert.equal(result.finding, "currency_mismatch");
  assert.equal(result.actionable, true);
});

test("successful provider payment requires a posted ledger with the exact amount", () => {
  const result = reconcilePaymentSnapshot({
    intent,
    provider,
    ledger: { ...ledger, amountMinor: "12499" }
  });
  assert.equal(result.finding, "ledger_amount_mismatch");
  assert.equal(result.actionable, true);
});

test("only a successful exact provider and ledger match is clean", () => {
  const result = reconcilePaymentSnapshot({ intent, provider, ledger });
  assert.deepEqual(result, { finding: "matched", actionable: false, reasons: [] });
});
