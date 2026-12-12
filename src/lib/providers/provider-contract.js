/**
 * Provider-neutral routing and verification contracts.
 * Provider implementations must run server-side; this module contains no secrets or network calls.
 */
export const PROVIDER_MODES = Object.freeze(["sandbox", "live"]);

export function createProviderDefinition(input) {
  if (!input || typeof input !== "object") throw new Error("Provider definition is required.");
  const id = String(input.id || "").trim().toLowerCase();
  const mode = String(input.mode || "").trim().toLowerCase();
  if (!/^[a-z0-9_-]{2,40}$/.test(id)) throw new Error("Provider ID is invalid.");
  if (!PROVIDER_MODES.includes(mode)) throw new Error("Provider mode must be sandbox or live.");
  const countries = (input.countries || []).map(value => String(value).trim().toUpperCase());
  const currencies = (input.currencies || []).map(value => String(value).trim().toUpperCase());
  const railTypes = (input.railTypes || []).map(value => String(value).trim().toLowerCase());
  const assets = (input.assets || []).map(value => String(value).trim().toUpperCase());
  const networks = (input.networks || []).map(value => String(value).trim().toLowerCase());
  return Object.freeze({
    id, name: String(input.name || id), mode,
    enabled: input.enabled === true,
    priority: Number.isFinite(input.priority) ? input.priority : 100,
    countries, currencies, railTypes, assets, networks,
    readiness: Object.freeze({
      accountApproved: input.accountApproved === true,
      credentialsConfigured: input.credentialsConfigured === true,
      webhookSecretConfigured: input.webhookSecretConfigured === true
    })
  });
}

export function isProviderReady(provider, mode = "sandbox") {
  return Boolean(
    provider &&
    provider.enabled === true &&
    provider.mode === mode &&
    provider.readiness?.accountApproved === true &&
    provider.readiness?.credentialsConfigured === true &&
    provider.readiness?.webhookSecretConfigured === true
  );
}

export function resolveProviderRoute(intent, providers, context = {}) {
  if (!intent || !Array.isArray(providers)) throw new Error("Payment intent and provider list are required.");
  const mode = String(context.mode || "sandbox").toLowerCase();
  const country = String(context.country || "").toUpperCase();
  const candidates = providers.filter(provider => {
    if (!isProviderReady(provider, mode)) return false;
    if (country && !provider.countries.includes(country)) return false;
    if (!provider.railTypes.includes(intent.railType)) return false;
    if (intent.currencyCode && !provider.currencies.includes(intent.currencyCode)) return false;
    if (intent.assetCode && !provider.assets.includes(intent.assetCode)) return false;
    if (intent.networkCode && !provider.networks.includes(intent.networkCode)) return false;
    return true;
  }).sort((a, b) => a.priority - b.priority);
  if (!candidates.length) {
    return { available: false, provider: null, reason: "no_enabled_provider_route" };
  }
  return { available: true, provider: candidates[0].id, mode, alternatives: candidates.slice(1).map(item => item.id) };
}

/**
 * A webhook is only a notification. A transaction becomes eligible for paid
 * status after signature validation and an authoritative provider-side check.
 */
export function evaluateProviderPayment({ intent, webhook, transaction }) {
  const reasons = [];
  if (!intent || !webhook || !transaction) throw new Error("Intent, webhook and verified transaction are required.");
  if (webhook.signatureVerified !== true) reasons.push("webhook_signature_invalid");
  if (transaction.authoritative !== true) reasons.push("provider_verification_missing");
  if (transaction.status !== "successful") reasons.push("provider_transaction_not_successful");
  if (String(transaction.reference || "") !== String(intent.reference || "")) reasons.push("reference_mismatch");
  if (String(transaction.currencyCode || "").toUpperCase() !== String(intent.currencyCode || "").toUpperCase()) reasons.push("currency_mismatch");
  if (String(transaction.amountMinor || "") !== String(intent.amountMinor || "")) reasons.push("amount_mismatch");
  return Object.freeze({
    accepted: reasons.length === 0,
    status: reasons.length === 0 ? "paid" : "review",
    reasons
  });
}
