import { withSupabase } from "npm:@supabase/server";

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

function classify(intent: any, provider: any, ledger: any) {
  if (!provider) return { finding: "missing_provider_record", details: { reason: "provider_verification_not_found" } };
  if (String(intent.reference) !== String(provider.reference)) return { finding: "manual_review", details: { reason: "reference_mismatch" } };
  if (String(intent.currency_code || "").toUpperCase() !== String(provider.currency || "").toUpperCase()) {
    return { finding: "currency_mismatch", details: { reason: "provider_currency_differs" } };
  }
  const providerAmount = String(provider.amount ?? "");
  if (!/^(0|[1-9]\d*)$/.test(providerAmount) || providerAmount !== String(intent.amount_minor ?? "")) {
    return { finding: "amount_mismatch", details: { reason: "provider_amount_differs_or_invalid" } };
  }
  const providerStatus = String(provider.status || "").toLowerCase();
  if (!["success", "failed", "abandoned", "reversed", "refunded"].includes(providerStatus)) {
    return { finding: "verification_unavailable", details: { reason: "provider_status_not_final", providerStatus } };
  }
  if (providerStatus === "success") {
    if (!ledger) return { finding: "ledger_missing", details: { reason: "successful_payment_has_no_linked_ledger_transaction" } };
    if (ledger.status !== "posted") return { finding: "ledger_unposted", details: { reason: "linked_ledger_transaction_not_posted" } };
    if (String(ledger.currencyCode || "").toUpperCase() !== String(provider.currency || "").toUpperCase()) {
      return { finding: "currency_mismatch", details: { reason: "ledger_currency_differs_from_provider" } };
    }
    if (String(ledger.amountMinor) !== providerAmount) return { finding: "ledger_amount_mismatch", details: { reason: "ledger_amount_differs" } };
  }
  if (["reversed", "refunded"].includes(providerStatus)) {
    return { finding: "manual_review", details: { reason: "provider_reports_reversal_or_refund_requiring_separate_workflow", providerStatus } };
  }
  if (["failed", "abandoned"].includes(providerStatus) &&
      ["paid", "reconciled"].includes(String(intent.status))) {
    return { finding: "status_mismatch", details: { reason: "local_paid_state_conflicts_with_provider_final_state", providerStatus } };
  }
  return { finding: "matched", details: { providerStatus } };
}

export default {
  fetch: withSupabase({ auth: "secret" }, async (req, ctx) => {
    if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
    const secretKey = Deno.env.get("PAYSTACK_SECRET_KEY") || "";
    if (!secretKey.startsWith("sk_test_")) return reply({ error: "paystack_sandbox_not_configured" }, 503);

    let body: Record<string, unknown> = {};
    try { body = await req.json(); } catch { return reply({ error: "invalid_json" }, 400); }
    const limit = Math.min(25, Math.max(1, Number.isInteger(body.limit) ? Number(body.limit) : 25));
    const offset = Math.min(1000000, Math.max(0, Number.isInteger(body.offset) ? Number(body.offset) : 0));
    const from = typeof body.from === "string" ? body.from : null;
    const to = typeof body.to === "string" ? body.to : null;
    if ((from && Number.isNaN(Date.parse(from))) || (to && Number.isNaN(Date.parse(to))) ||
        (from && to && Date.parse(to) < Date.parse(from))) {
      return reply({ error: "invalid_reconciliation_window" }, 400);
    }

    const { data: run, error: runError } = await ctx.supabaseAdmin
      .from("pb_reconciliation_runs")
      .insert({
        provider_code: "paystack", environment: "sandbox", run_type: "manual",
        window_start: from, window_end: to, status: "running"
      })
      .select("id").single();
    if (runError || !run) return reply({ error: "reconciliation_run_create_failed" }, 500);

    let query = ctx.supabaseAdmin.from("pb_payment_intents")
      .select("id, reference, amount_minor, currency_code, status, provider_code, provider_transaction_id, ledger_transaction_id")
      .eq("provider_code", "paystack")
      .in("status", ["pending", "processing", "unknown", "review", "underpaid", "overpaid", "paid", "reconciliation_pending", "reconciled"])
      .order("created_at", { ascending: true }).range(offset, offset + limit - 1);
    if (from) query = query.gte("created_at", from);
    if (to) query = query.lte("created_at", to);
    const { data: intents, error: intentsError } = await query;
    if (intentsError) {
      await ctx.supabaseAdmin.from("pb_reconciliation_runs").update({
        status: "failed", completed_at: new Date().toISOString(), error_code: "intent_query_failed"
      }).eq("id", run.id);
      return reply({ error: "reconciliation_intent_query_failed", runId: run.id }, 500);
    }

    const results = [];
    for (const intent of intents || []) {
      let providerData: any = null;
      let providerLookupError: string | null = null;
      try {
        const response = await fetch("https://api.paystack.co/transaction/verify/" + encodeURIComponent(intent.reference), {
          headers: { Authorization: "Bearer " + secretKey },
          signal: AbortSignal.timeout(12000)
        });
        const payload = await response.json().catch(() => null);
        if (response.ok && payload?.status === true && payload?.data) providerData = payload.data;
        else if (response.status === 404) providerLookupError = "provider_record_not_found";
        else providerLookupError = "provider_verification_api_error";
      } catch {
        providerLookupError = "provider_verification_network_error";
      }

      let ledger: any = null;
      if (intent.ledger_transaction_id) {
        const { data: ledgerRow } = await ctx.supabaseAdmin.from("pb_ledger_transactions")
          .select("id,status,currency_code").eq("id", intent.ledger_transaction_id).maybeSingle();
        if (ledgerRow) {
          const { data: entries } = await ctx.supabaseAdmin.from("pb_ledger_entries")
            .select("direction,amount_minor").eq("transaction_id", ledgerRow.id);
          const debits = (entries || []).filter((entry: any) => entry.direction === "debit")
            .reduce((sum: bigint, entry: any) => sum + BigInt(String(entry.amount_minor)), 0n);
          ledger = { id: ledgerRow.id, status: ledgerRow.status, currencyCode: ledgerRow.currency_code, amountMinor: debits.toString() };
        }
      }

      const result = providerData
        ? classify(intent, providerData, ledger)
        : { finding: providerLookupError === "provider_record_not_found" ? "missing_provider_record" : "verification_unavailable",
            details: { reason: providerLookupError } };
      const providerAmount = providerData?.amount == null ? null : String(providerData.amount);
      const item = {
        run_id: run.id, payment_intent_id: intent.id,
        provider_reference: intent.reference,
        provider_transaction_id: providerData?.id == null ? null : String(providerData.id),
        finding: result.finding, local_status: intent.status,
        provider_status: providerData?.status == null ? null : String(providerData.status),
        local_amount_minor: intent.amount_minor, provider_amount_minor: providerAmount,
        local_currency_code: intent.currency_code, provider_currency_code: providerData?.currency || null,
        ledger_transaction_id: ledger?.id || intent.ledger_transaction_id || null,
        details: result.details
      };
      const { error: itemError } = await ctx.supabaseAdmin.from("pb_reconciliation_items").insert(item);
      if (itemError) {
        results.push({ intentId: intent.id, finding: "persistence_error" });
        continue;
      }
      if (providerData?.id != null) {
        await ctx.supabaseAdmin.from("pb_payment_intents")
          .update({ provider_transaction_id: String(providerData.id) })
          .eq("id", intent.id);
      }
      results.push({ intentId: intent.id, finding: result.finding });
    }

    const counts: Record<string, number> = {};
    for (const item of results) counts[item.finding] = (counts[item.finding] || 0) + 1;
    const exceptions = results.filter(item => item.finding !== "matched").length;
    const finalStatus = results.some(item => item.finding === "persistence_error")
      ? "failed" : exceptions ? "completed_with_exceptions" : "completed";
    await ctx.supabaseAdmin.from("pb_reconciliation_runs").update({
      status: finalStatus, completed_at: new Date().toISOString(),
      summary: { total: results.length, matched: results.length - exceptions, exceptions, byFinding: counts }
    }).eq("id", run.id);

    return reply({
      runId: run.id, status: finalStatus, total: results.length,
      matched: results.length - exceptions, exceptions, byFinding: counts,
      nextOffset: results.length === limit ? offset + results.length : null
    });
  })
};
