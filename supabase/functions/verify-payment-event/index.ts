import { requireBusinessAccount } from "../_shared/merchant-auth.ts";
import { withSupabase } from "npm:@supabase/server";
import { consumeUserRateLimit } from "../_shared/rate-limit.ts";



function parseAmount(value: unknown): bigint | null {
  const input = String(value ?? "").trim();
  const match = /^(0|[1-9]\d*)(?:\.(\d{1,10}))?$/.exec(input);
  if (!match) return null;
  return BigInt(match[1]) * 10n ** 10n + BigInt((match[2] ?? "").padEnd(10, "0"));
}

function normalizeText(value: unknown) {
  return String(value ?? "").trim();
}

function isEvmNetwork(network: string) {
  return ["ethereum", "base", "polygon", "arbitrum", "optimism", "avalanche", "bsc", "bnb"]
    .includes(network.toLowerCase());
}

function normalizeDestination(network: string, value: unknown) {
  const address = normalizeText(value);
  return isEvmNetwork(network) ? address.toLowerCase() : address;
}

function normalizeTransactionHash(network: string, value: unknown) {
  const hash = normalizeText(value);
  return isEvmNetwork(network) && hash.startsWith("0x") ? hash.toLowerCase() : hash;
}

function corsHeadersFor(req: Request) {
  const configuredOrigins = Deno.env.get("PAYBRIDGE_ALLOWED_ORIGINS") || "";
  const allowedOrigins = new Set([
    "https://paybridge.samuelobinna31.workers.dev",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    ...configuredOrigins.split(",").map(origin => origin.trim()).filter(Boolean)
  ]);
  const origin = req.headers.get("origin") || "";
  return {
    ...(allowedOrigins.has(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
    "Vary": "Origin"
  };
}

const handler = withSupabase({ auth: "user" }, async (req, ctx) => {
  const corsHeaders = corsHeadersFor(req);
  function reply(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Cache-Control": "no-store" }
    });
  }
  
  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);

  const merchantId = ctx.userClaims?.id ?? ctx.jwtClaims?.sub;
  if (!merchantId) return reply({ error: "unauthorized" }, 401);
  const accountAccess = await requireBusinessAccount(ctx, merchantId);
  if (!accountAccess.ok) return reply({ error: accountAccess.error }, accountAccess.status);
  const withinRateLimit = await consumeUserRateLimit(ctx.supabaseAdmin, merchantId, "verify-payment-event", 20, 60);
  if (!withinRateLimit) return reply({ error: "rate_limit_exceeded", retryAfterSeconds: 60 }, 429);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply({ error: "invalid_json" }, 400);
  }

  const paymentRequestId = normalizeText(body.paymentRequestId);
  const asset = normalizeText(body.asset).toUpperCase();
  const network = normalizeText(body.network).toLowerCase();
  const transactionHash = normalizeTransactionHash(network, body.transactionHash);
  const amount = parseAmount(body.amount);
  const destination = normalizeText(body.destination);
  const reference = normalizeText(body.reference);
  const confirmations = Number.isInteger(body.confirmations) && Number(body.confirmations) >= 0
    ? Number(body.confirmations) : 0;
  const blockNumber = Number.isSafeInteger(body.blockNumber) && Number(body.blockNumber) >= 0
    ? Number(body.blockNumber) : null;

  if (!paymentRequestId || !transactionHash || transactionHash.length > 200 ||
      !amount || amount <= 0n || !asset || asset.length > 24 ||
      !network || network.length > 80 || !destination || destination.length > 256 ||
      !reference || reference.length > 160) {
    return reply({ error: "invalid_payment_event" }, 400);
  }

  const { data: paymentRequest, error: requestError } = await ctx.supabase
    .from("payment_requests")
    .select("id, merchant_id, reference, amount, asset, network, destination, status, expires_at")
    .eq("id", paymentRequestId)
    .maybeSingle();

  if (requestError || !paymentRequest || paymentRequest.merchant_id !== merchantId) {
    return reply({ error: "payment_request_not_found" }, 404);
  }

  const { data: duplicate, error: duplicateError } = await ctx.supabaseAdmin
    .from("payment_events")
    .select("id")
    .eq("network", network)
    .eq("transaction_hash", transactionHash)
    .limit(1)
    .maybeSingle();

  if (duplicateError) return reply({ error: "duplicate_check_failed" }, 500);
  if (duplicate) return reply({ error: "duplicate_transaction" }, 409);

  const reasons: string[] = [];
  const expectedAmount = parseAmount(paymentRequest.amount);

  if (expectedAmount === null) reasons.push("invalid_expected_amount");
  else if (amount < expectedAmount) reasons.push("underpayment");
  else if (amount > expectedAmount) reasons.push("overpayment");

  if (normalizeText(paymentRequest.asset).toUpperCase() !== asset) reasons.push("asset_mismatch");
  if (normalizeText(paymentRequest.network).toLowerCase() !== network) reasons.push("network_mismatch");
  if (normalizeText(paymentRequest.reference) !== reference) reasons.push("reference_mismatch");
  if (normalizeDestination(network, paymentRequest.destination) !== normalizeDestination(network, destination)) {
    reasons.push("destination_mismatch");
  }

  if (paymentRequest.status === "paid") reasons.push("request_already_paid");
  if (paymentRequest.status === "expired") reasons.push("request_expired");
  if (paymentRequest.status === "cancelled") reasons.push("request_cancelled");
  if (paymentRequest.expires_at && Date.now() > Date.parse(paymentRequest.expires_at)) {
    reasons.push("request_expired");
  }

  const uniqueReasons = [...new Set(reasons)];
  // A merchant-submitted payload is not independent chain evidence. Even a
  // perfectly matching hash/amount/address remains an observation for review.
  const payloadMatches = uniqueReasons.length === 0;
  const accepted = false;
  const verificationStatus = "review";
  let nextRequestStatus = "review";
  if (uniqueReasons.length === 1 && uniqueReasons[0] === "underpayment") nextRequestStatus = "underpaid";
  else if (uniqueReasons.length === 1 && uniqueReasons[0] === "overpayment") nextRequestStatus = "overpaid";
  else if (uniqueReasons.includes("request_expired")) nextRequestStatus = "expired";

  const eventPayload = {
    paymentRequestId,
    transactionHash,
    amount: String(body.amount),
    asset,
    network,
    destination,
    reference,
    confirmations,
    blockNumber
  };

  const { data: insertedEvent, error: insertError } = await ctx.supabaseAdmin
    .from("payment_events")
    .insert({
      payment_request_id: paymentRequestId,
      merchant_id: merchantId,
      source: "sandbox",
      event_type: "payment.observed",
      transaction_hash: transactionHash,
      amount: String(body.amount),
      asset,
      network,
      destination,
      reference,
      confirmations,
      block_number: blockNumber,
      verification_status: verificationStatus,
      verification_reasons: uniqueReasons,
      event_payload: eventPayload
    })
    .select("id")
    .single();

  if (insertError?.code === "23505") return reply({ error: "duplicate_transaction" }, 409);
  if (insertError || !insertedEvent) return reply({ error: "event_record_failed" }, 500);

  if (paymentRequest.status === "pending" || paymentRequest.status === "review") {
    const { error: updateError } = await ctx.supabaseAdmin
      .from("payment_requests")
      .update({ status: nextRequestStatus })
      .eq("id", paymentRequestId)
      .eq("merchant_id", merchantId);
    if (updateError) return reply({ error: "request_status_update_failed", eventId: insertedEvent.id }, 500);
  }

  return reply({
    accepted,
    payloadMatches,
    verificationStatus,
    requestStatus: nextRequestStatus,
    reasons: payloadMatches ? ["sandbox_payload_not_independently_verified"] : uniqueReasons,
    eventId: insertedEvent.id,
    transactionHash,
    verificationMode: "unverified_sandbox_payload"
  }, accepted ? 200 : 202);
});

export default {
  fetch(req: Request) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(req) });
    return handler(req);
  }
};
