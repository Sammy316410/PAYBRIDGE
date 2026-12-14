import { withSupabase } from "npm:@supabase/server";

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
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Cache-Control": "no-store" }
    });

  if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
  const merchantId = ctx.userClaims?.id ?? ctx.jwtClaims?.sub;
  if (!merchantId) return reply({ error: "unauthorized" }, 401);

  const { data: profile, error: profileError } = await ctx.supabaseAdmin
    .from("merchant_profiles")
    .select("account_type")
    .eq("user_id", merchantId)
    .maybeSingle();
  if (profileError) return reply({ error: "account_lookup_failed" }, 500);
  if (!profile || profile.account_type !== "business") {
    return reply({ error: "business_account_required" }, 403);
  }

  let input: Record<string, unknown>;
  try {
    input = await req.json();
  } catch {
    return reply({ error: "invalid_json_body" }, 400);
  }

  const operation = String(input.operation || "");
  const amountMinor = String(input.amountMinor || "");
  const currencyCode = String(input.currencyCode || "").trim().toUpperCase();
  const idempotencyKey = String(input.idempotencyKey || "");
  const reference = String(input.reference || "");
  const counterparty = String(input.counterparty || "").trim();
  const note = String(input.note || "").trim();

  if (!["sandbox_topup", "sandbox_send", "sandbox_withdrawal"].includes(operation)) {
    return reply({ error: "sandbox_wallet_operation_not_allowed" }, 400);
  }
  if (!/^\d{1,15}$/.test(amountMinor) || BigInt(amountMinor) <= 0n) {
    return reply({ error: "sandbox_wallet_amount_invalid" }, 400);
  }
  if (!/^[A-Z]{3}$/.test(currencyCode) || !["NGN", "USD", "GHS", "ZAR", "KES"].includes(currencyCode)) {
    return reply({ error: "sandbox_wallet_currency_invalid" }, 400);
  }
  if (!/^[A-Za-z0-9_-]{12,100}$/.test(idempotencyKey) ||
      !/^[A-Za-z0-9_-]{10,120}$/.test(reference)) {
    return reply({ error: "sandbox_wallet_reference_invalid" }, 400);
  }
  if (counterparty.length > 100 || note.length > 160) {
    return reply({ error: "sandbox_wallet_text_too_long" }, 400);
  }
  if (operation !== "sandbox_topup" && !counterparty) {
    return reply({ error: "sandbox_wallet_counterparty_required" }, 400);
  }

  const { data, error } = await ctx.supabaseAdmin.rpc("pb_post_sandbox_wallet_operation", {
    p_user_id: merchantId,
    p_operation: operation,
    p_amount_minor: amountMinor,
    p_currency_code: currencyCode,
    p_idempotency_key: idempotencyKey,
    p_reference: reference,
    p_counterparty: counterparty || null,
    p_note: note || null
  });

  if (error) {
    const message = String(error.message || "");
    if (message.includes("insufficient_sandbox_balance")) {
      return reply({ error: "insufficient_sandbox_balance", message: "The available sandbox balance is too low for this operation." }, 409);
    }
    if (message.includes("business_account_required")) return reply({ error: "business_account_required" }, 403);
    if (message.includes("idempotency_conflict")) return reply({ error: "sandbox_wallet_idempotency_conflict" }, 409);
    if (message.includes("not_posted")) return reply({ error: "sandbox_wallet_transaction_not_posted" }, 409);
    if (message.includes("invalid") || message.includes("not_allowed") || message.includes("required") || message.includes("too_long")) {
      return reply({ error: "sandbox_wallet_validation_failed", message }, 400);
    }
    return reply({ error: "sandbox_wallet_posting_failed", message: "The sandbox ledger operation could not be posted." }, 500);
  }
  return reply({ transaction: data });
});

export default {
  fetch(req: Request) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(req) });
    return handler(req);
  }
};
