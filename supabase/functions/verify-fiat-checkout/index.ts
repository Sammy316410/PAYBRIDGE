import { requireBusinessAccount } from "../_shared/merchant-auth.ts";
import { withSupabase } from "npm:@supabase/server";
import { consumeUserRateLimit } from "../_shared/rate-limit.ts";
import { evaluatePaystackVerification, resolvePaystackIntentStatus } from "../_shared/paystack.js";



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
  const withinRateLimit = await consumeUserRateLimit(ctx.supabaseAdmin, merchantId, "verify-fiat-checkout", 20, 60);
  if (!withinRateLimit) return reply({ error: "rate_limit_exceeded", retryAfterSeconds: 60 }, 429);

  const secretKey = Deno.env.get("PAYSTACK_SECRET_KEY") || "";
  if (!secretKey.startsWith("sk_test_")) return reply({ error: "paystack_sandbox_not_configured" }, 503);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ error: "invalid_json" }, 400); }
  const requestedIntentId = String(body.intentId || "").trim();
  const requestedReference = String(body.reference || "").trim();
  const byId = /^[0-9a-f-]{36}$/i.test(requestedIntentId);
  const byReference = /^[A-Za-z0-9.=\-]{8,100}$/.test(requestedReference);
  if (!byId && !byReference) return reply({ error: "invalid_intent_reference" }, 400);

  let lookup = ctx.supabaseAdmin
    .from("pb_payment_intents")
    .select("id, merchant_id, reference, amount_minor, currency_code, provider_code, status, metadata")
    .eq("merchant_id", merchantId);
  lookup = byId ? lookup.eq("id", requestedIntentId) : lookup.eq("reference", requestedReference);
  const { data: intent, error: lookupError } = await lookup.maybeSingle();

  if (lookupError || !intent) return reply({ error: "payment_intent_not_found" }, 404);
  if (intent.metadata?.refundReview) {
    return reply({
      intentId: intent.id,
      reference: intent.reference,
      status: intent.status,
      accepted: false,
      manualReviewRequired: true,
      error: "refund_review_manual_only_no_automatic_reposting"
    }, 409);
  }
  const intentId = intent.id;
  if (intent.provider_code !== "paystack") return reply({ error: "unsupported_provider" }, 400);
  if (intent.status === "paid" || intent.status === "reconciled") {
    return reply({ intentId, reference: intent.reference, status: intent.status, accepted: true, replayed: true });
  }
  if (["failed", "expired", "cancelled"].includes(intent.status)) {
    return reply({ intentId, reference: intent.reference, status: intent.status, accepted: false, terminal: true }, 409);
  }

  let response: Response;
  try {
    response = await fetch("https://api.paystack.co/transaction/verify/" + encodeURIComponent(intent.reference), {
      headers: { Authorization: "Bearer " + secretKey },
      signal: AbortSignal.timeout(12000)
    });
  } catch {
    if (intent.status === "pending" || intent.status === "processing") {
      await ctx.supabaseAdmin.from("pb_payment_intents").update({ status: "unknown" }).eq("id", intent.id);
    }
    return reply({ intentId, reference: intent.reference, status: "unknown", error: "provider_verification_unavailable_retry_same_intent" }, 202);
  }

  let providerBody: any;
  try { providerBody = await response.json(); } catch { providerBody = null; }
  if (!response.ok || providerBody?.status !== true || !providerBody?.data) {
    return reply({ intentId, reference: intent.reference, status: intent.status, error: "provider_verification_failed" }, 502);
  }

  const evaluation = evaluatePaystackVerification(providerBody.data, intent);
  const statusResolution = resolvePaystackIntentStatus(providerBody.data.status, intent.status, evaluation.accepted);
  let nextStatus = statusResolution.status;
  let ledgerTransactionId: string | null = null;
  if (evaluation.accepted) {
    const { data: postedLedgerId, error: postingError } = await ctx.supabaseAdmin.rpc("pb_post_verified_payment", {
      p_intent_id: intent.id,
      p_provider_transaction_id: String(providerBody.data.id || ""),
      p_provider_reference: String(providerBody.data.reference || ""),
      p_provider_currency: String(providerBody.data.currency || ""),
      p_provider_amount_minor: String(providerBody.data.amount || "")
    });
    if (postingError || !postedLedgerId) {
      return reply({ intentId, reference: intent.reference, status: "reconciliation_pending", error: "verified_payment_ledger_posting_failed" }, 503);
    }
    ledgerTransactionId = String(postedLedgerId);
    nextStatus = "paid";
  }

  if (nextStatus !== intent.status && !evaluation.accepted) {
    const { error: updateError } = await ctx.supabaseAdmin.from("pb_payment_intents")
      .update({
        status: nextStatus,
        metadata: {
          ...(intent.metadata || {}),
          lastProviderVerification: {
            checkedAt: new Date().toISOString(),
            providerStatus: providerBody.data.status,
            transactionId: providerBody.data.id || null,
            reasons: evaluation.reasons
          }
        }
      })
      .eq("id", intent.id);
    if (updateError) return reply({ intentId, reference: intent.reference, status: "unknown", error: "status_persistence_failed" }, 500);
  }

  return reply({
    intentId, reference: intent.reference, status: nextStatus,
    accepted: evaluation.accepted, reasons: evaluation.reasons,
    ledgerTransactionId,
    verificationMode: "provider_api_authoritative_sandbox"
  }, evaluation.accepted ? 200 : 202);
});

export default {
  fetch(req: Request) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(req) });
    return handler(req);
  }
};
