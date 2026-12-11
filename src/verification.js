const normalize = (value) => String(value ?? "").trim().toLowerCase();

const toMinorUnits = (value) => {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount <= 0) return null;
  return Math.round(amount * 100);
};

/**
 * Deterministic payment-event verifier.
 * This validates supplied event data only; it does not query a blockchain.
 */
export function verifyPaymentEvent(request, event, options = {}) {
  const reasons = [];
  const expectedAmount = toMinorUnits(request?.amount);
  const receivedAmount = toMinorUnits(event?.amount);

  if (expectedAmount === null || receivedAmount === null) {
    reasons.push("invalid_amount");
  } else if (expectedAmount !== receivedAmount) {
    reasons.push(receivedAmount < expectedAmount ? "underpayment" : "overpayment");
  }

  if (!normalize(request?.asset) || normalize(request.asset) !== normalize(event?.asset)) {
    reasons.push("asset_mismatch");
  }
  if (!normalize(request?.network) || normalize(request.network) !== normalize(event?.network)) {
    reasons.push("network_mismatch");
  }
  if (!normalize(request?.reference) || normalize(request.reference) !== normalize(event?.reference)) {
    reasons.push("reference_mismatch");
  }
  if (request?.destination && normalize(request.destination) !== normalize(event?.destination)) {
    reasons.push("destination_mismatch");
  }

  const txHash = normalize(event?.txHash);
  if (!txHash) reasons.push("missing_transaction_hash");
  if (txHash && (options.seenTransactionHashes ?? []).some((seen) => normalize(seen) === txHash)) {
    reasons.push("duplicate_transaction");
  }

  if (request?.status === "paid") reasons.push("request_already_paid");
  if (request?.status === "expired") reasons.push("request_expired");
  if (request?.expiresAt && Number.isFinite(Date.parse(request.expiresAt)) && Date.now() > Date.parse(request.expiresAt)) {
    reasons.push("request_expired");
  }

  const uniqueReasons = [...new Set(reasons)];
  const payloadMatches = uniqueReasons.length === 0;
  return {
    accepted: false,
    payloadMatches,
    status: payloadMatches ? "review" : "attention",
    reasons: payloadMatches ? ["sandbox_payload_not_independently_verified"] : uniqueReasons,
    checkedAt: new Date().toISOString(),
    transactionHash: event?.txHash ?? null,
    verificationMode: "unverified_sandbox_payload"
  };
}
