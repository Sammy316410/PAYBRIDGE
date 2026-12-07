import test from "node:test";
import assert from "node:assert/strict";
import { createProviderDefinition, evaluateProviderPayment, isProviderReady, resolveProviderRoute } from "../src/lib/providers/provider-contract.js";

const readyPaystack = createProviderDefinition({
  id: "paystack", name: "Paystack test adapter", mode: "sandbox", enabled: true,
  accountApproved: true, credentialsConfigured: true, webhookSecretConfigured: true,
  countries: ["NG"], currencies: ["NGN"], railTypes: ["fiat_bank_transfer", "fiat_card"], priority: 10
});
const intent = { reference: "PB-100", amountMinor: "500000", currencyCode: "NGN", railType: "fiat_bank_transfer" };

test("provider readiness requires account approval, credentials and webhook secret", () => {
  assert.equal(isProviderReady(readyPaystack), true);
  const incomplete = createProviderDefinition({ id: "flutterwave", mode: "sandbox", enabled: true, accountApproved: true, credentialsConfigured: true, countries: ["NG"], currencies: ["NGN"], railTypes: ["fiat_card"] });
  assert.equal(isProviderReady(incomplete), false);
});

test("selects only enabled, ready providers that support the exact route", () => {
  const secondary = createProviderDefinition({
    id: "backup", mode: "sandbox", enabled: true, accountApproved: true,
    credentialsConfigured: true, webhookSecretConfigured: true,
    countries: ["NG"], currencies: ["NGN"], railTypes: ["fiat_bank_transfer"], priority: 20
  });
  assert.deepEqual(resolveProviderRoute(intent, [secondary, readyPaystack], { country: "NG" }), {
    available: true, provider: "paystack", mode: "sandbox", alternatives: ["backup"]
  });
});

test("fails closed when no provider is enabled for a route", () => {
  assert.deepEqual(resolveProviderRoute(intent, [], { country: "NG" }), {
    available: false, provider: null, reason: "no_enabled_provider_route"
  });
  assert.equal(resolveProviderRoute(intent, [readyPaystack], { country: "GH" }).available, false);
});

test("does not accept a webhook without signature verification", () => {
  const result = evaluateProviderPayment({
    intent,
    webhook: { signatureVerified: false },
    transaction: { authoritative: true, status: "successful", reference: "PB-100", currencyCode: "NGN", amountMinor: "500000" }
  });
  assert.equal(result.accepted, false);
  assert.ok(result.reasons.includes("webhook_signature_invalid"));
});

test("requires authoritative verification and exact amount, currency and reference", () => {
  const valid = evaluateProviderPayment({
    intent, webhook: { signatureVerified: true },
    transaction: { authoritative: true, status: "successful", reference: "PB-100", currencyCode: "NGN", amountMinor: "500000" }
  });
  assert.equal(valid.status, "paid");
  const mismatch = evaluateProviderPayment({
    intent, webhook: { signatureVerified: true },
    transaction: { authoritative: true, status: "successful", reference: "PB-100", currencyCode: "USD", amountMinor: "500000" }
  });
  assert.equal(mismatch.status, "review");
  assert.ok(mismatch.reasons.includes("currency_mismatch"));
});
