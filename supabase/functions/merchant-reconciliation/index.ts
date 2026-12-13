import { requireBusinessAccount } from "../_shared/merchant-auth.ts";
import { withSupabase } from "npm:@supabase/server";
import { consumeUserRateLimit } from "../_shared/rate-limit.ts";



function classify(intent: any, provider: any, ledger: any) {
  if (!provider) return { finding: "missing_provider_record", details: { reason: "provider_verification_not_found" } };
  if (String(intent.reference) !== String(provider.reference)) return { finding: "manual_review", details: { reason: "reference_mismatch" } };
  if (String(intent.currency_code || "").toUpperCase() !== String(provider.currency || "").toUpperCase()) {
    return { finding: "currency_mismatch", details: { reason: "provider_currency_differs" } };
  }
  const amount = String(provider.amount ?? "");
  if (!/^(0|[1-9]\d*)$/.test(amount) || amount !== String(intent.amount_minor ?? "")) {
    return { finding: "amount_mismatch", details: { reason: "provider_amount_differs_or_invalid" } };
  }
  const status = String(provider.status || "").toLowerCase();
  if (!["success", "failed", "abandoned", "reversed", "refunded"].includes(status)) {
    return { finding: "verification_unavailable", details: { reason: "provider_status_not_final", providerStatus: status } };
  }
  if (status === "success") {
    if (!ledger) return { finding: "ledger_missing", details: { reason: "successful_payment_has_no_linked_ledger_transaction" } };
    if (ledger.status !== "posted") return { finding: "ledger_unposted", details: { reason: "linked_ledger_transaction_not_posted" } };
    if (String(ledger.currencyCode || "").toUpperCase() !== String(provider.currency || "").toUpperCase()) {
      return { finding: "currency_mismatch", details: { reason: "ledger_currency_differs_from_provider" } };
    }
    if (String(ledger.amountMinor) !== amount) return { finding: "ledger_amount_mismatch", details: { reason: "ledger_amount_differs" } };
  }
  if (["reversed", "refunded"].includes(status)) {
    return { finding: "manual_review", details: { reason: "provider_reversal_or_refund_requires_separate_workflow", providerStatus: status } };
  }
  if (["failed", "abandoned"].includes(status) && ["paid", "reconciled"].includes(String(intent.status))) {
    return { finding: "status_mismatch", details: { reason: "local_paid_state_conflicts_with_provider_final_state" } };
  }
  return { finding: "matched", details: { providerStatus: status } };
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
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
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
  
    const merchantId = ctx.userClaims?.id ?? ctx.jwtClaims?.sub;
    if (!merchantId) return reply({ error: "unauthorized" }, 401);
  const accountAccess = await requireBusinessAccount(ctx, merchantId);
  if (!accountAccess.ok) return reply({ error: accountAccess.error }, accountAccess.status);
    if (req.method === "POST") {
      const withinRateLimit = await consumeUserRateLimit(ctx.supabaseAdmin, merchantId, "merchant-reconciliation", 5, 60);
      if (!withinRateLimit) return reply({ error: "rate_limit_exceeded", retryAfterSeconds: 60 }, 429);
    }

    if (req.method === "GET") {
      const { data, error } = await ctx.supabaseAdmin.from("pb_reconciliation_items")
        .select("id,run_id,provider_reference,provider_transaction_id,finding,local_status,provider_status,local_amount_minor,provider_amount_minor,local_currency_code,provider_currency_code,details,created_at,payment_intent:pb_payment_intents!inner(merchant_id)")
        .eq("payment_intent.merchant_id", merchantId)
        .order("created_at", { ascending: false }).limit(50);
      if (error) return reply({ error: "reconciliation_findings_load_failed" }, 500);
      return reply({ items: (data || []).map((item: any) => {
        const { payment_intent, ...visible } = item;
        return visible;
      }) });
    }

    if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
    const secretKey = Deno.env.get("PAYSTACK_SECRET_KEY") || "";
    if (!secretKey.startsWith("sk_test_")) return reply({ error: "paystack_sandbox_not_configured" }, 503);
    let body: Record<string, unknown> = {};
    try { body = await req.json(); } catch { return reply({ error: "invalid_json" }, 400); }
    const limit = Math.min(25, Math.max(1, Number.isInteger(body.limit) ? Number(body.limit) : 25));
    const offset = Math.min(1000000, Math.max(0, Number.isInteger(body.offset) ? Number(body.offset) : 0));

    const { data: intents, error: intentError } = await ctx.supabaseAdmin.from("pb_payment_intents")
      .select("id,reference,amount_minor,currency_code,status,provider_transaction_id,ledger_transaction_id")
      .eq("merchant_id", merchantId).eq("provider_code", "paystack")
      .in("status", ["pending","processing","unknown","review","underpaid","overpaid","paid","reconciliation_pending","reconciled"])
      .order("created_at", { ascending: true }).range(offset, offset + limit - 1);
    if (intentError) return reply({ error: "merchant_payment_intents_load_failed" }, 500);

    const { data: run, error: runError } = await ctx.supabaseAdmin.from("pb_reconciliation_runs")
      .insert({ provider_code: "paystack", environment: "sandbox", run_type: "manual", started_by: merchantId, status: "running" })
      .select("id").single();
    if (runError || !run) return reply({ error: "reconciliation_run_create_failed" }, 500);

    const results = [];
    for (const intent of intents || []) {
      let provider: any = null;
      let providerError: string | null = null;
      try {
        const response = await fetch("https://api.paystack.co/transaction/verify/" + encodeURIComponent(intent.reference), {
          headers: { Authorization: "Bearer " + secretKey }, signal: AbortSignal.timeout(12000)
        });
        const payload = await response.json().catch(() => null);
        if (response.ok && payload?.status === true && payload?.data) provider = payload.data;
        else providerError = response.status === 404 ? "provider_record_not_found" : "provider_verification_api_error";
      } catch { providerError = "provider_verification_network_error"; }

      let ledger: any = null;
      if (intent.ledger_transaction_id) {
        const { data: row } = await ctx.supabaseAdmin.from("pb_ledger_transactions")
          .select("id,status,currency_code").eq("id", intent.ledger_transaction_id).maybeSingle();
        if (row) {
          const { data: entries } = await ctx.supabaseAdmin.from("pb_ledger_entries")
            .select("direction,amount_minor").eq("transaction_id", row.id);
          const debits = (entries || []).filter((entry: any) => entry.direction === "debit")
            .reduce((sum: bigint, entry: any) => sum + BigInt(String(entry.amount_minor)), 0n);
          ledger = { id: row.id, status: row.status, currencyCode: row.currency_code, amountMinor: debits.toString() };
        }
      }

      const result = provider ? classify(intent, provider, ledger) : {
        finding: providerError === "provider_record_not_found" ? "missing_provider_record" : "verification_unavailable",
        details: { reason: providerError }
      };
      const { error: insertError } = await ctx.supabaseAdmin.from("pb_reconciliation_items").insert({
        run_id: run.id, payment_intent_id: intent.id, provider_reference: intent.reference,
        provider_transaction_id: provider?.id == null ? null : String(provider.id),
        finding: result.finding, local_status: intent.status,
        provider_status: provider?.status == null ? null : String(provider.status),
        local_amount_minor: intent.amount_minor,
        provider_amount_minor: provider?.amount == null ? null : String(provider.amount),
        local_currency_code: intent.currency_code,
        provider_currency_code: provider?.currency || null,
        ledger_transaction_id: ledger?.id || intent.ledger_transaction_id || null,
        details: result.details
      });
      if (insertError) results.push({ intentId: intent.id, finding: "persistence_error" });
      else {
        if (provider?.id != null) await ctx.supabaseAdmin.from("pb_payment_intents")
          .update({ provider_transaction_id: String(provider.id) }).eq("id", intent.id);
        results.push({ intentId: intent.id, finding: result.finding });
      }
    }

    const counts: Record<string, number> = {};
    for (const item of results) counts[item.finding] = (counts[item.finding] || 0) + 1;
    const exceptions = results.filter(item => item.finding !== "matched").length;
    const status = results.some(item => item.finding === "persistence_error") ? "failed"
      : exceptions ? "completed_with_exceptions" : "completed";
    await ctx.supabaseAdmin.from("pb_reconciliation_runs").update({
      status, completed_at: new Date().toISOString(),
      summary: { total: results.length, matched: results.length - exceptions, exceptions, byFinding: counts }
    }).eq("id", run.id);
    return reply({
      runId: run.id, status, total: results.length, matched: results.length - exceptions,
      exceptions, byFinding: counts,
      nextOffset: results.length === limit ? offset + results.length : null
    });
  });

export default {
  fetch(req: Request) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(req) });
    return handler(req);
  }
};
