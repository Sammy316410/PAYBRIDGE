import test from "node:test";
import assert from "node:assert/strict";
import { createPaymentIntent, formatMinorUnits, getCurrencyCapability, parseAmountToMinorUnits } from "../src/lib/payment-model.js";

test("parses fiat amounts exactly into minor units", () => {
  assert.equal(parseAmountToMinorUnits("125.40", 2), 12540n);
  assert.equal(parseAmountToMinorUnits("500", 2), 50000n);
  assert.equal(parseAmountToMinorUnits("125", 0), 125n);
  assert.equal(parseAmountToMinorUnits("1.234", 3), 1234n);
});
test("rejects invalid, zero, negative, exponent and excessive-precision amounts", () => {
  for (const value of ["0", "-1", "1e3", "1.001", "NaN", "1,000", ""]) assert.throws(() => parseAmountToMinorUnits(value, 2));
});
test("distinguishes display support from transaction and settlement support", () => {
  const ngn = getCurrencyCapability("ngn");
  assert.equal(ngn.known, true);
  assert.equal(ngn.display, true);
  assert.equal(ngn.transaction, false);
  assert.equal(ngn.settlement, false);
  assert.equal(getCurrencyCapability("ZZZ").known, false);
});
test("creates a fiat intent without conflating currency with digital assets", () => {
  const intent = createPaymentIntent({ amount: "2500.50", currencyCode: "NGN", railType: "fiat_bank_transfer", reference: "PB-NGN-001", idempotencyKey: "idem-ngn-001", provider: "sandbox" });
  assert.equal(intent.amountMinor, "250050");
  assert.equal(intent.currencyCode, "NGN");
  assert.equal(intent.assetCode, null);
  assert.equal(intent.networkCode, null);
  assert.equal(intent.capability.transaction, false);
});
test("requires explicit asset and network for digital-asset intents", () => {
  assert.throws(() => createPaymentIntent({ amount: "10", railType: "crypto_wallet", reference: "PB-CRYPTO-001", idempotencyKey: "idem-crypto-001" }), /asset and a network/);
  const intent = createPaymentIntent({ amount: "10.25", assetCode: "USDC", networkCode: "base", railType: "crypto_wallet", reference: "PB-CRYPTO-002", idempotencyKey: "idem-crypto-002" });
  assert.equal(intent.currencyCode, null);
  assert.equal(intent.assetCode, "USDC");
  assert.equal(intent.networkCode, "base");
});
test("requires idempotency and a supported rail", () => {
  assert.throws(() => createPaymentIntent({ amount: "10", currencyCode: "USD", railType: "fiat_card", reference: "PB-1" }), /idempotency key/);
  assert.throws(() => createPaymentIntent({ amount: "10", currencyCode: "USD", railType: "unknown", reference: "PB-2", idempotencyKey: "i-2" }), /Unsupported payment rail/);
});
test("formats minor units using configured currency precision", () => {
  assert.match(formatMinorUnits(123450n, "NGN", "en-NG"), /1,234\.50|₦1,234\.50/);
});
