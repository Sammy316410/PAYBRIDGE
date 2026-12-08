const FINDINGS = Object.freeze([
  "matched", "missing_provider_record", "missing_local_intent", "amount_mismatch",
  "currency_mismatch", "status_mismatch", "ledger_missing", "ledger_unposted",
  "ledger_amount_mismatch", "verification_unavailable", "manual_review"
]);

const FINAL_PROVIDER_STATUSES = new Set(["success", "successful", "failed", "abandoned", "reversed", "refunded"]);

export function normaliseProviderSnapshot(input) {
  if (!input || typeof input !== "object") throw new Error("Provider snapshot is required.");
  const reference = String(input.reference || "").trim();
  const status = String(input.status || "").trim().toLowerCase();
  const currencyCode = String(input.currencyCode || "").trim().toUpperCase();
  const amountMinor = String(input.amountMinor ?? "");
  if (!reference) throw new Error("Provider reference is required.");
  if (!/^[a-z]{3}$/.test(currencyCode.toLowerCase())) throw new Error("Provider currency is invalid.");
  if (!/^(0|[1-9]\d*)$/.test(amountMinor)) throw new Error("Provider amount must be integer minor units.");
  if (!status) throw new Error("Provider status is required.");
  return Object.freeze({
    reference, status, currencyCode, amountMinor,
    transactionId: input.transactionId == null ? null : String(input.transactionId)
  });
}

export function reconcilePaymentSnapshot({ intent, provider, ledger }) {
  if (!intent && !provider) throw new Error("At least one side of the reconciliation is required.");
  if (!intent) return Object.freeze({ finding: "missing_local_intent", actionable: true, reasons: ["provider_record_has_no_local_intent"] });
  if (!provider) return Object.freeze({ finding: "missing_provider_record", actionable: true, reasons: ["local_intent_has_no_provider_record"] });
  const reasons = [];
  if (String(intent.reference || "") !== provider.reference) reasons.push("reference_mismatch");
  if (String(intent.currencyCode || "").toUpperCase() !== provider.currencyCode) reasons.push("currency_mismatch");
  if (String(intent.amountMinor ?? "") !== provider.amountMinor) reasons.push("amount_mismatch");
  if (reasons.includes("currency_mismatch")) return Object.freeze({ finding: "currency_mismatch", actionable: true, reasons });
  if (reasons.includes("amount_mismatch")) return Object.freeze({ finding: "amount_mismatch", actionable: true, reasons });
  if (reasons.length) return Object.freeze({ finding: "manual_review", actionable: true, reasons });
  if (!FINAL_PROVIDER_STATUSES.has(provider.status)) {
    return Object.freeze({ finding: "verification_unavailable", actionable: true, reasons: ["provider_status_not_final"] });
  }
  if (provider.status === "reversed" || provider.status === "refunded") {
    return Object.freeze({
      finding: "manual_review",
      actionable: true,
      reasons: [provider.status === "reversed" ? "provider_reports_reversal" : "provider_reports_refund"]
    });
  }
  if (provider.status === "success" || provider.status === "successful") {
    if (!ledger) return Object.freeze({ finding: "ledger_missing", actionable: true, reasons: ["verified_payment_has_no_ledger_transaction"] });
    if (ledger.status !== "posted") return Object.freeze({ finding: "ledger_unposted", actionable: true, reasons: ["ledger_transaction_is_not_posted"] });
    if (ledger.currencyCode && String(ledger.currencyCode).toUpperCase() !== provider.currencyCode) {
      return Object.freeze({ finding: "currency_mismatch", actionable: true, reasons: ["ledger_currency_differs_from_provider"] });
    }
    if (String(ledger.amountMinor ?? "") !== provider.amountMinor) {
      return Object.freeze({ finding: "ledger_amount_mismatch", actionable: true, reasons: ["ledger_amount_differs_from_provider"] });
    }
  }
  if (provider.status === "failed" || provider.status === "abandoned") {
    if (intent.status === "paid" || intent.status === "reconciled") {
      return Object.freeze({ finding: "status_mismatch", actionable: true, reasons: ["local_payment_is_paid_but_provider_reports_failure"] });
    }
  }
  return Object.freeze({ finding: "matched", actionable: false, reasons: [] });
}

export function summariseReconciliation(findings) {
  if (!Array.isArray(findings)) throw new Error("Reconciliation findings must be an array.");
  const summary = { total: findings.length, matched: 0, exceptions: 0, byFinding: {} };
  for (const item of findings) {
    if (!FINDINGS.includes(item.finding)) throw new Error("Unknown reconciliation finding.");
    summary.byFinding[item.finding] = (summary.byFinding[item.finding] || 0) + 1;
    if (item.finding === "matched") summary.matched += 1;
    else summary.exceptions += 1;
  }
  return Object.freeze({ ...summary, byFinding: Object.freeze(summary.byFinding) });
}
