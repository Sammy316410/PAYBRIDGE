import { requireBusinessAccount } from "../_shared/merchant-auth.ts";
import { withSupabase } from "npm:@supabase/server";
import { consumeUserRateLimit } from "../_shared/rate-limit.ts";
import { buildPaystackInitializePayload, parseFiatAmountToMinor } from "../_shared/paystack.js";



async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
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
  const withinRateLimit = await consumeUserRateLimit(ctx.supabaseAdmin, merchantId, "create-fiat-checkout", 10, 60);
  if (!withinRateLimit) return reply({ error: "rate_limit_exceeded", retryAfterSeconds: 60 }, 429);

  const secretKey = Deno.env.get("PAYSTACK_SECRET_KEY") || "";
  if (!secretKey.startsWith("sk_test_")) return reply({ error: "paystack_sandbox_not_configured" }, 503);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ error: "invalid_json" }, 400); }

  const currencyCode = String(body.currencyCode || "").trim().toUpperCase();
  const email = String(body.email || "").trim().toLowerCase();
  const customerName = String(body.customerName || "").trim().slice(0, 120);
  const idempotencyKey = String(body.idempotencyKey || "").trim();
  const countryCode = String(body.countryCode || "").trim().toUpperCase() || null;
  const amountDecimal = String(body.amount ?? "").trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey) ||
      (countryCode && !/^[A-Z]{2}$/.test(countryCode))) {
    return reply({ error: "invalid_checkout_request" }, 400);
  }

  let amountMinor: string;
  try { amountMinor = parseFiatAmountToMinor(amountDecimal, currencyCode); }
  catch (error) { return reply({ error: error instanceof Error ? error.message : "invalid_checkout_amount" }, 400); }

  const canonicalRequest = JSON.stringify({ amountDecimal, amountMinor, currencyCode, email, customerName, countryCode, provider: "paystack", mode: "sandbox" });
  const requestHash = await sha256(canonicalRequest);

  const { data: existing, error: lookupError } = await ctx.supabaseAdmin
    .from("pb_payment_intents")
    .select("id, reference, status, request_hash, metadata, provider_reference")
    .eq("merchant_id", merchantId)
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();

  if (lookupError) return reply({ error: "idempotency_lookup_failed" }, 500);
  if (existing) {
    if (existing.request_hash !== requestHash) return reply({ error: "idempotency_key_reused_with_different_request" }, 409);
    const checkoutUrl = existing.metadata?.checkoutUrl || null;
    return reply({
      intentId: existing.id, reference: existing.reference, status: existing.status,
      checkoutUrl, replayed: true
    }, checkoutUrl ? 200 : 202);
  }

  const reference = "PB-" + crypto.randomUUID().replaceAll("-", "").toUpperCase();
  const { data: intent, error: insertError } = await ctx.supabaseAdmin
    .from("pb_payment_intents")
    .insert({
      merchant_id: merchantId,
      reference,
      idempotency_key: idempotencyKey,
      request_hash: requestHash,
      amount_decimal: amountDecimal,
      amount_minor: amountMinor,
      currency_code: currencyCode,
      rail_type: "provider_defined",
      provider_code: "paystack",
      country_code: countryCode,
      status: "pending",
      metadata: { customerName, customerEmail: email, environment: "sandbox" }
    })
    .select("id, reference, status")
    .single();

  if (insertError || !intent) {
    if (insertError?.code === "23505") return reply({ error: "checkout_initialization_in_progress_retry_safely" }, 409);
    return reply({ error: "payment_intent_create_failed" }, 500);
  }

  let payload: Record<string, unknown>;
  try {
    payload = buildPaystackInitializePayload({
      email, amountMinor, currencyCode, reference,
      callbackUrl: Deno.env.get("PAYBRIDGE_CHECKOUT_CALLBACK_URL") || undefined
    });
  } catch (error) {
    await ctx.supabaseAdmin.from("pb_payment_intents").update({ status: "failed" }).eq("id", intent.id);
    return reply({ error: error instanceof Error ? error.message : "invalid_checkout_payload" }, 400);
  }

  let providerResponse: Response;
  try {
    providerResponse = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: { Authorization: "Bearer " + secretKey, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(12000)
    });
  } catch {
    await ctx.supabaseAdmin.from("pb_payment_intents")
      .update({ status: "unknown", metadata: { customerName, customerEmail: email, environment: "sandbox", reconciliationRequired: true } })
      .eq("id", intent.id);
    return reply({ intentId: intent.id, reference, status: "unknown", error: "provider_response_unknown_do_not_create_a_new_intent" }, 202);
  }

  let providerBody: any;
  try { providerBody = await providerResponse.json(); }
  catch { providerBody = null; }

  if (!providerResponse.ok || providerBody?.status !== true || !providerBody?.data?.authorization_url) {
    await ctx.supabaseAdmin.from("pb_payment_intents")
      .update({ status: "failed", metadata: { customerName, customerEmail: email, environment: "sandbox", providerError: providerBody?.message || "provider_initialization_failed" } })
      .eq("id", intent.id);
    return reply({ intentId: intent.id, reference, status: "failed", error: "provider_initialization_failed" }, 502);
  }

  const checkoutUrl = String(providerBody.data.authorization_url);
  if (!checkoutUrl.startsWith("https://checkout.paystack.com/")) {
    await ctx.supabaseAdmin.from("pb_payment_intents").update({ status: "review" }).eq("id", intent.id);
    return reply({ intentId: intent.id, reference, status: "review", error: "unexpected_provider_checkout_url" }, 502);
  }

  const { error: updateError } = await ctx.supabaseAdmin.from("pb_payment_intents")
    .update({
      provider_reference: String(providerBody.data.reference || reference),
      metadata: {
        customerName, customerEmail: email, environment: "sandbox",
        checkoutUrl, accessCode: providerBody.data.access_code || null
      }
    })
    .eq("id", intent.id);

  if (updateError) return reply({ intentId: intent.id, reference, status: "unknown", error: "checkout_created_but_persistence_failed" }, 202);
  return reply({ intentId: intent.id, reference, status: "pending", checkoutUrl, replayed: false }, 201);
});

export default {
  fetch(req: Request) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(req) });
    return handler(req);
  }
};
