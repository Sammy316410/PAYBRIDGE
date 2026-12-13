import { withSupabase } from "npm:@supabase/server";
import { consumeUserRateLimit } from "../_shared/rate-limit.ts";
import { normalizePaystackBankDirectory } from "../_shared/paystack-banks.js";


const MARKETS: Record<string, { country: string; currency: string }> = {
  NG: { country: "nigeria", currency: "NGN" },
  GH: { country: "ghana", currency: "GHS" },
  ZA: { country: "south africa", currency: "ZAR" },
  KE: { country: "kenya", currency: "KES" }
};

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
  const userId = ctx.userClaims?.id ?? ctx.jwtClaims?.sub;
  if (!userId) return reply({ error: "unauthorized" }, 401);
  const withinRateLimit = await consumeUserRateLimit(ctx.supabaseAdmin, userId, "list-paystack-banks", 30, 60);
  if (!withinRateLimit) return reply({ error: "rate_limit_exceeded", retryAfterSeconds: 60 }, 429);

  const countryCode = String(new URL(req.url).searchParams.get("countryCode") || "NG").toUpperCase();
  const market = MARKETS[countryCode];
  if (!market) return reply({ error: "unsupported_bank_directory_region" }, 400);
  const secretKey = Deno.env.get("PAYSTACK_SECRET_KEY") || "";
  if (!secretKey.startsWith("sk_test_")) return reply({ error: "paystack_sandbox_not_configured" }, 503);

  const records: any[] = [];
  let cursor = "";
  for (let page = 0; page < 10; page++) {
    const url = new URL("https://api.paystack.co/bank");
    url.searchParams.set("country", market.country);
    url.searchParams.set("currency", market.currency);
    url.searchParams.set("use_cursor", "true");
    url.searchParams.set("perPage", "100");
    if (cursor) url.searchParams.set("next", cursor);
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Authorization: "Bearer " + secretKey },
        signal: AbortSignal.timeout(12000)
      });
    } catch {
      return reply({ error: "paystack_bank_directory_unavailable" }, 502);
    }
    let payload: any;
    try { payload = await response.json(); } catch { payload = null; }
    if (!response.ok || payload?.status !== true || !Array.isArray(payload?.data)) {
      return reply({ error: "paystack_bank_directory_unavailable" }, 502);
    }
    records.push(...payload.data);
    const next = String(payload?.meta?.next || "");
    if (!next || next === cursor) break;
    cursor = next;
  }
  const banks = normalizePaystackBankDirectory(records, countryCode, market.currency);
  return reply({
    banks, countryCode, currencyCode: market.currency, provider: "paystack",
    environment: "sandbox", count: banks.length
  });
});

export default {
  fetch(req: Request) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(req) });
    return handler(req);
  }
};
