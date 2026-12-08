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
