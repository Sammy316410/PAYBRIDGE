const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, content-type",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Content-Type": "application/json",
  "Cache-Control": "no-store"
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET") return reply({ error: "method_not_allowed" }, 405);

  const reference = new URL(req.url).searchParams.get("reference")?.trim() || "";
  if (!/^[A-Za-z0-9-]{8,100}$/.test(reference)) return reply({ error: "invalid_payment_reference" }, 400);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceKey) return reply({ error: "payment_service_unavailable" }, 503);
  const headers = { apikey: serviceKey, Authorization: "Bearer " + serviceKey };

  try {
    const intentUrl = new URL(supabaseUrl + "/rest/v1/pb_payment_intents");
    intentUrl.searchParams.set("select", "reference,amount_decimal,currency_code,status,metadata,merchant_id");
    intentUrl.searchParams.set("reference", "eq." + reference);
    intentUrl.searchParams.set("limit", "1");
    const intentResponse = await fetch(intentUrl, { headers });
    if (!intentResponse.ok) return reply({ error: "payment_lookup_failed" }, 502);
    const intents = await intentResponse.json();
    const intent = intents?.[0];
    if (!intent) return reply({ error: "payment_request_not_found" }, 404);

    const profileUrl = new URL(supabaseUrl + "/rest/v1/merchant_profiles");
    profileUrl.searchParams.set("select", "business_name");
    profileUrl.searchParams.set("user_id", "eq." + intent.merchant_id);
    profileUrl.searchParams.set("limit", "1");
    const profileResponse = await fetch(profileUrl, { headers });
    if (!profileResponse.ok) return reply({ error: "merchant_lookup_failed" }, 502);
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
    });
  } catch {
    return reply({ error: "payment_lookup_failed" }, 500);
  }
});
