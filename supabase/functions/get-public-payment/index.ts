function allowedOrigins() {
  const configuredOrigins = Deno.env.get("PAYBRIDGE_ALLOWED_ORIGINS") || "";
  return new Set([
    "https://paybridge.samuelobinna31.workers.dev",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    ...configuredOrigins.split(",").map(origin => origin.trim()).filter(Boolean)
  ]);
}

function corsHeaders(req: Request) {
  const origin = req.headers.get("Origin") || "";
  return {
    ...(allowedOrigins().has(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Headers": "apikey, content-type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Vary": "Origin",
    "Content-Type": "application/json",
    "Cache-Control": "no-store"
  };
}

function reply(body: unknown, status = 200, req: Request, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(req), ...extraHeaders } });
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    const origin = req.headers.get("Origin") || "";
    if (origin && !allowedOrigins().has(origin)) return new Response("forbidden", { status: 403, headers: corsHeaders(req) });
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }
  if (req.method !== "GET") return reply({ error: "method_not_allowed" }, 405, req);

  const reference = new URL(req.url).searchParams.get("reference")?.trim() || "";
  if (!/^[A-Za-z0-9-]{8,100}$/.test(reference)) return reply({ error: "invalid_payment_reference" }, 400, req);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceKey) return reply({ error: "payment_service_unavailable" }, 503, req);

  // Only trust the Cloudflare-provided client address. x-forwarded-for is
  // caller-controlled in some deployment paths and must not key public limits.
  const clientIp = req.headers.get("cf-connecting-ip")?.trim() || "";
  if (!clientIp) return reply({ error: "rate_limit_identity_unavailable" }, 503, req);
  const keyHash = await sha256(clientIp);
  const serviceHeaders = {
    apikey: serviceKey,
    Authorization: "Bearer " + serviceKey,
    "Content-Type": "application/json"
  };

  try {
    const rateResponse = await fetch(new URL(supabaseUrl + "/rest/v1/rpc/consume_public_payment_rate_limit"), {
      method: "POST",
      headers: serviceHeaders,
      body: JSON.stringify({ p_key_hash: keyHash, p_limit: 60, p_window_seconds: 60 })
    });
    if (!rateResponse.ok) return reply({ error: "rate_limit_service_unavailable" }, 503, req);
    const allowed = await rateResponse.json();
    if (allowed !== true) return reply({ error: "rate_limit_exceeded" }, 429, req, { "Retry-After": "60" });

    const headers = { apikey: serviceKey, Authorization: "Bearer " + serviceKey };
    const intentUrl = new URL(supabaseUrl + "/rest/v1/pb_payment_intents");
    intentUrl.searchParams.set("select", "reference,amount_decimal,currency_code,status,metadata,merchant_id");
    intentUrl.searchParams.set("reference", "eq." + reference);
    intentUrl.searchParams.set("limit", "1");
    const intentResponse = await fetch(intentUrl, { headers });
    if (!intentResponse.ok) return reply({ error: "payment_lookup_failed" }, 502, req);
    const intents = await intentResponse.json();
    const intent = intents?.[0];
    if (!intent) return reply({ error: "payment_request_not_found" }, 404, req);

    const profileUrl = new URL(supabaseUrl + "/rest/v1/merchant_profiles");
    profileUrl.searchParams.set("select", "business_name");
    profileUrl.searchParams.set("user_id", "eq." + intent.merchant_id);
    profileUrl.searchParams.set("limit", "1");
    const profileResponse = await fetch(profileUrl, { headers });
    if (!profileResponse.ok) return reply({ error: "merchant_lookup_failed" }, 502, req);
    const profiles = await profileResponse.json();
    const rawCheckoutUrl = intent.metadata?.checkoutUrl || null;
    const checkoutUrl = typeof rawCheckoutUrl === "string" && rawCheckoutUrl.startsWith("https://checkout.paystack.com/")
      ? rawCheckoutUrl : null;

    return reply({
      reference: intent.reference,
      amount: String(intent.amount_decimal),
      currencyCode: String(intent.currency_code || "NGN"),
      businessName: profiles?.[0]?.business_name || "PAYBRIDGE business",
      status: String(intent.status || "pending"),
      checkoutUrl: ["pending", "processing", "unknown"].includes(String(intent.status)) ? checkoutUrl : null
    }, 200, req);
  } catch {
    return reply({ error: "payment_lookup_failed" }, 500, req);
  }
});
