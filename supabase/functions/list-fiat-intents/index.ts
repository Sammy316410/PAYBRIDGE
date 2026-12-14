import { requireBusinessAccount } from "../_shared/merchant-auth.ts";
import { withSupabase } from "npm:@supabase/server";
import { consumeUserRateLimit } from "../_shared/rate-limit.ts";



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
    "Access-Control-Allow-Methods": "GET, OPTIONS",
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
  
  if (req.method !== "GET") return reply({ error: "method_not_allowed" }, 405);
  const merchantId = ctx.userClaims?.id ?? ctx.jwtClaims?.sub;
  if (!merchantId) return reply({ error: "unauthorized" }, 401);
  const accountAccess = await requireBusinessAccount(ctx, merchantId);
  if (!accountAccess.ok) return reply({ error: accountAccess.error }, accountAccess.status);
  const withinRateLimit = await consumeUserRateLimit(ctx.supabaseAdmin, merchantId, "list-fiat-intents", 60, 60);
  if (!withinRateLimit) return reply({ error: "rate_limit_exceeded", retryAfterSeconds: 60 }, 429);

  const { data, error } = await ctx.supabaseAdmin
    .from("pb_payment_intents")
    .select("id, reference, amount_decimal, amount_minor, currency_code, provider_code, country_code, status, provider_reference, metadata, created_at, updated_at")
    .eq("merchant_id", merchantId)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return reply({ error: "payment_intents_load_failed" }, 500);
  const intents = (data || []).map((row: any) => ({
    id: row.id,
    reference: row.reference,
    amount: String(row.amount_decimal),
    amountMinor: String(row.amount_minor),
    currencyCode: row.currency_code,
    providerCode: row.provider_code,
    countryCode: row.country_code,
    status: row.status,
    providerReference: row.provider_reference,
    checkoutUrl: row.metadata?.checkoutUrl || null,
    refundReview: row.metadata?.refundReview || null,
    lastProviderVerification: row.metadata?.lastProviderVerification || null,
    customerName: row.metadata?.customerName || "Fiat checkout",
    customerEmail: row.metadata?.customerEmail || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }));
  return reply({ intents });
});

export default {
  fetch(req: Request) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(req) });
    return handler(req);
  }
};
