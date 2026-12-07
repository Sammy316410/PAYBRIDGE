const DECIMAL = /^(?:0|[1-9]\\d*)(?:\\.\\d+)?$/;

export function normaliseLedgerEntries(entries) {
  if (!Array.isArray(entries) || entries.length < 2) throw new Error("A ledger transaction requires at least two entries.");
  return entries.map((entry, index) => {
    const direction = String(entry.direction || "").toLowerCase();
    const currencyCode = String(entry.currencyCode || "").toUpperCase();
    const amountMinor = String(entry.amountMinor ?? "");
    if (!["debit", "credit"].includes(direction)) throw new Error(`Entry ${index + 1} has an invalid direction.`);
    if (!/^[A-Z]{3}$/.test(currencyCode)) throw new Error(`Entry ${index + 1} has an invalid currency.`);
    if (!/^[1-9]\\d*$/.test(amountMinor)) throw new Error(`Entry ${index + 1} must have a positive integer minor-unit amount.`);
    return Object.freeze({ accountId: String(entry.accountId || ""), direction, currencyCode, amountMinor: BigInt(amountMinor) });
  });
}

export function validateBalancedLedgerTransaction(entries) {
  const normalised = normaliseLedgerEntries(entries);
  const currencies = new Set(normalised.map(entry => entry.currencyCode));
  if (currencies.size !== 1) throw new Error("A ledger transaction cannot mix currencies.");
  const debits = normalised.filter(entry => entry.direction === "debit").reduce((sum, entry) => sum + entry.amountMinor, 0n);
  const credits = normalised.filter(entry => entry.direction === "credit").reduce((sum, entry) => sum + entry.amountMinor, 0n);
  if (debits !== credits) throw new Error("Ledger transaction is not balanced.");
  return Object.freeze({ balanced: true, currencyCode: normalised[0].currencyCode, debits: debits.toString(), credits: credits.toString(), entryCount: normalised.length });
}

const ALLOWED_TRANSITIONS = Object.freeze({
  created: ["pending", "cancelled", "expired"],
  pending: ["processing", "unknown", "review", "underpaid", "overpaid", "paid", "failed", "expired", "cancelled", "reconciliation_pending"],
  processing: ["unknown", "review", "underpaid", "overpaid", "paid", "failed", "reconciliation_pending"],
  unknown: ["processing", "review", "paid", "failed", "reconciliation_pending"],
  review: ["pending", "processing", "paid", "failed", "underpaid", "overpaid", "reconciliation_pending"],
  underpaid: ["pending", "review", "paid", "failed", "reconciliation_pending"],
  overpaid: ["review", "paid", "reconciliation_pending"],
  paid: ["reconciliation_pending", "reconciled"],
  reconciliation_pending: ["paid", "failed", "reconciled"],
  failed: [],
  expired: [],
  cancelled: [],
  reconciled: []
});

export function canTransitionPaymentStatus(from, to) {
  return Boolean(ALLOWED_TRANSITIONS[String(from || "").toLowerCase()]?.includes(String(to || "").toLowerCase()));
}

export function buildWebhookDedupeKey(providerCode, environment, providerEventId) {
  const provider = String(providerCode || "").trim().toLowerCase();
  const mode = String(environment || "").trim().toLowerCase();
  const eventId = String(providerEventId || "").trim();
  if (!provider || !["sandbox", "live"].includes(mode) || !eventId) throw new Error("Provider, environment and provider event ID are required.");
  return `${provider}:${mode}:${eventId}`;
}

export function evaluateIdempotentReplay(existing, incomingRequestHash) {
  if (!existing) return { action: "execute" };
  if (existing.requestHash !== incomingRequestHash) {
    return { action: "reject", reason: "idempotency_key_reused_with_different_request" };
  }
  return { action: "replay", response: existing.response ?? null, resourceId: existing.resourceId ?? null };
}
