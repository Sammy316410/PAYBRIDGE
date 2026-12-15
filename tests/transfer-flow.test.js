import test from "node:test";
import assert from "node:assert/strict";
import {
  amountToMinorUnits, completeTransfer, describeTransferOutcome,
  transferNeedsSettlement, describeLedgerActivity, normalizePaybridgeAccountNumber, isValidPaybridgeAccountNumber
} from "../src/lib/transfer-flow.js";

test("accepts canonical Personal and Business PAYBRIDGE account identifiers", () => {
  assert.equal(normalizePaybridgeAccountNumber("PB-PER-1234567890"), "PB-PER-1234567890");
  assert.equal(normalizePaybridgeAccountNumber(" pb-biz-0987654321 "), "PB-BIZ-0987654321");
  assert.equal(isValidPaybridgeAccountNumber("PB-BIZ-0987654321"), true);
  assert.equal(normalizePaybridgeAccountNumber("1234567890"), "");
  assert.equal(normalizePaybridgeAccountNumber("PB-PER-123456789"), "");
  assert.equal(normalizePaybridgeAccountNumber("PB-OTHER-1234567890"), "");
  assert.equal(isValidPaybridgeAccountNumber("PB-PER-123"), false);
});

test("converts amounts to exact minor units", () => {
  assert.equal(amountToMinorUnits("100", "NGN"), "10000");
  assert.equal(amountToMinorUnits("19.99", "USD"), "1999");
  assert.equal(amountToMinorUnits("0.1", "USD"), "10");
  assert.throws(() => amountToMinorUnits("1.005", "USD"), /decimal places/);
  assert.throws(() => amountToMinorUnits("-5", "NGN"), /Invalid/);
  assert.throws(() => amountToMinorUnits("1e3", "NGN"), /Invalid/);
  assert.throws(() => amountToMinorUnits("0", "NGN"), /greater than zero/);
});

test("provider transfers never post a second debit from the browser", async () => {
  let debits = 0;
  const out = await completeTransfer({
    record: { status: "success", reference: "PBX-1", amount: 100, currencyCode: "NGN" },
    receipt: { provider: "paystack", walletDebit: "posted" },
    postDebit: async () => { debits += 1; return { status: "posted" }; }
  });
  assert.equal(debits, 0);
  assert.equal(out.receipt.walletDebit, "posted");
  assert.equal(out.receipt.status, "success");
});

test("a failed provider transfer is carried through as failed with its reversal state", async () => {
  const out = await completeTransfer({
    record: { status: "FAILED", reference: "PBX-1" },
    receipt: { provider: "paystack", walletDebit: "reversed" },
    postDebit: async () => { throw new Error("must not be called"); }
  });
  assert.equal(out.receipt.status, "failed");
  assert.equal(out.receipt.walletDebit, "reversed");
});

test("simulated transfers post exactly one idempotent debit and are marked as simulations", async () => {
  const calls = [];
  const out = await completeTransfer({
    record: { reference: "PB-REF-1", amount: 2500, currencyCode: "NGN", customer: "Demo", destination: "Bank · 123" },
    receipt: { idempotencyKey: "pbx-key-123456789012" },
    postDebit: async input => { calls.push(input); return { status: "posted", reference: "PB-REF-1" }; }
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].amountMinor, "250000");
  assert.equal(calls[0].idempotencyKey, "pbx-key-123456789012");
  assert.equal(out.receipt.simulated, true);
  assert.equal(out.receipt.status, "recorded");
  assert.equal(out.receipt.walletDebit, "posted");
});

test("an unconfirmed simulated debit produces no receipt", async () => {
  await assert.rejects(completeTransfer({
    record: { reference: "R", amount: 10, currencyCode: "NGN" }, receipt: {},
    postDebit: async () => ({ status: "failed" })
  }), /not confirmed/);
  await assert.rejects(completeTransfer({
    record: { reference: "R", amount: 10, currencyCode: "GHS" }, receipt: {},
    postDebit: async () => ({ status: "posted" })
  }), /supports NGN and USD/);
});

test("receipt wording matches what actually happened", () => {
  assert.equal(describeTransferOutcome({ provider: "paystack", status: "success", walletDebit: "posted" }).tone, "success");
  assert.match(describeTransferOutcome({ provider: "paystack", status: "failed", walletDebit: "reversed" }).subtitle, /reversed/);
  assert.equal(describeTransferOutcome({ provider: "paystack", status: "pending", walletDebit: "posted" }).tone, "pending");
  assert.equal(describeTransferOutcome({ provider: "paystack", status: "failed", walletDebit: "reversal_pending" }).tone, "review");
  assert.equal(describeTransferOutcome({ provider: "paystack", status: "review", walletDebit: "posted" }).tone, "review");
  const simulated = describeTransferOutcome({ status: "recorded", walletDebit: "posted" });
  assert.match(simulated.title, /Simulated/);
  assert.match(simulated.subtitle, /No bank was contacted/);
  // never claims success without a confirmed debit
  assert.notEqual(describeTransferOutcome({ provider: "paystack", status: "success", walletDebit: "not_debited" }).tone, "success");
  assert.equal(describeTransferOutcome({ kind: "gift" }).title, "Gift order preview");
});

test("only unsettled provider transfers offer a status check", () => {
  assert.equal(transferNeedsSettlement({ provider: "paystack", status: "pending", walletDebit: "posted" }), true);
  assert.equal(transferNeedsSettlement({ provider: "paystack", status: "failed", walletDebit: "reversal_pending" }), true);
  assert.equal(transferNeedsSettlement({ provider: "paystack", status: "success", walletDebit: "posted" }), false);
  assert.equal(transferNeedsSettlement({ provider: "paystack", status: "failed", walletDebit: "reversed" }), false);
  assert.equal(transferNeedsSettlement({ status: "recorded" }), false);
});

test("labels persisted ledger activity, including reversals", () => {
  assert.equal(describeLedgerActivity({ operation: "sandbox_topup" }).label, "Wallet funding");
  assert.equal(describeLedgerActivity({ operation: "sandbox_topup", counterparty: "Reversal of PBX-1" }).label, "Transfer reversal");
  assert.equal(describeLedgerActivity({ operation: "sandbox_transfer" }).incoming, false);
  assert.equal(describeLedgerActivity({ operation: "sandbox_receive" }).incoming, true);
  assert.equal(describeLedgerActivity({}).label, "Wallet activity");
});
