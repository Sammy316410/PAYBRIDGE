import test from "node:test";
import assert from "node:assert/strict";
import {
  PAYSTACK_NG_SANDBOX_FIXTURE,
  validatePaystackSandboxFixture,
  parseSandboxTransferAmount,
  buildPaystackSandboxRecipientPayload,
  buildPaystackSandboxTransferPayload
} from "../supabase/functions/_shared/paystack-transfers.js";

test("accepts only Paystack's documented NG sandbox bank fixture", () => {
  assert.deepEqual(validatePaystackSandboxFixture(PAYSTACK_NG_SANDBOX_FIXTURE), PAYSTACK_NG_SANDBOX_FIXTURE);
  assert.throws(() => validatePaystackSandboxFixture({ ...PAYSTACK_NG_SANDBOX_FIXTURE, accountNumber: "1234567890" }), /[Oo]nly Paystack's documented/);
  assert.throws(() => validatePaystackSandboxFixture({ ...PAYSTACK_NG_SANDBOX_FIXTURE, countryCode: "US" }), /[Oo]nly Paystack's documented/);
});

test("bounds sandbox transfer amounts and converts to kobo exactly", () => {
  assert.equal(parseSandboxTransferAmount("100"), "10000");
  assert.equal(parseSandboxTransferAmount("999.99"), "99999");
  assert.throws(() => parseSandboxTransferAmount("99.99"), /between NGN 100 and NGN 1,000/);
  assert.throws(() => parseSandboxTransferAmount("1000.01"), /between NGN 100 and NGN 1,000/);
  assert.throws(() => parseSandboxTransferAmount("1e3"), /positive decimal/);
});

test("builds recipient payload only from provider-resolved name", () => {
  assert.deepEqual(buildPaystackSandboxRecipientPayload("John Doe"), {
    type: "nuban", name: "John Doe", account_number: "1000000001",
    bank_code: "057", currency: "NGN", description: "PAYBRIDGE sandbox test recipient"
  });
  assert.throws(() => buildPaystackSandboxRecipientPayload(" "), /verified account name/);
});

test("builds only valid bounded Paystack sandbox transfer payloads", () => {
  assert.deepEqual(buildPaystackSandboxTransferPayload({
    amountMinor: "10000", recipientCode: "RCP_test123", reference: "PBX-0123456789ABCDEF0123456789ABCDEF"
  }), {
    source: "balance", amount: "10000", recipient: "RCP_test123",
    reference: "PBX-0123456789ABCDEF0123456789ABCDEF",
    reason: "PAYBRIDGE sandbox transfer test", currency: "NGN"
  });
  assert.throws(() => buildPaystackSandboxTransferPayload({
    amountMinor: "1000", recipientCode: "RCP_test123", reference: "PBX-0123456789ABCDEF0123456789ABCDEF"
  }), /amount is invalid/);
});
