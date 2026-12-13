import { withSupabase } from "npm:@supabase/server";
import { evaluatePaystackVerification, getPaystackWebhookRetryDelaySeconds, isPaystackWebhookRetryExhausted, resolvePaystackIntentStatus } from "../_shared/paystack.js";

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

async function processOne(ctx: any, inboxId: string) {
  const { data: eventRow, error: loadError } = await ctx.supabaseAdmin
    .from("pb_provider_webhook_inbox")
    .select("id, provider_code, environment, event_type, payload, signature_verified, status, attempts")
    .eq("id", inboxId)
    .maybeSingle();
  if (loadError || !eventRow) return { inboxId, outcome: "not_found" };
  // Check the trust marker before terminal-state handling too. An unsigned row
  // must never be accepted merely because an older processor marked it terminal.
  if (eventRow.signature_verified !== true) {
    await ctx.supabaseAdmin.from("pb_provider_webhook_inbox").update({
      status: "ignored",
      processed_at: new Date().toISOString(),
      processing_started_at: null,
      last_error: "signature_verification_required"
    }).eq("id", inboxId);
    return { inboxId, outcome: "ignored_unverified_signature" };
  }
  if (["processed", "ignored"].includes(eventRow.status)) return { inboxId, outcome: eventRow.status };

  const attempts = Number(eventRow.attempts || 0) + 1;
  const now = new Date().toISOString();
  const { data: claimed, error: claimError } = await ctx.supabaseAdmin
    .from("pb_provider_webhook_inbox")
    .update({ status: "processing", attempts, last_attempt_at: now, processing_started_at: now, last_error: null })
    .eq("id", inboxId)
    .in("status", ["received", "failed"])
    .select("id")
    .maybeSingle();
  if (claimError) return { inboxId, outcome: "claim_failed" };
  if (!claimed) return { inboxId, outcome: "already_claimed" };

  const fail = async (reason: string) => {
    if (isPaystackWebhookRetryExhausted(attempts)) {
      await ctx.supabaseAdmin.from("pb_provider_webhook_inbox").update({
        status: "ignored",
        processed_at: new Date().toISOString(),
        last_error: ("permanent_failure_after_" + attempts + "_attempts:" + reason).slice(0, 500),
        processing_started_at: null
      }).eq("id", inboxId);
      return { inboxId, outcome: "permanently_failed", reason };
    }
    const delaySeconds = getPaystackWebhookRetryDelaySeconds(attempts);
    await ctx.supabaseAdmin.from("pb_provider_webhook_inbox").update({
      status: "failed",
      last_error: reason.slice(0, 500),
      available_at: new Date(Date.now() + delaySeconds * 1000).toISOString(),
      processing_started_at: null
    }).eq("id", inboxId);
    return { inboxId, outcome: "retry_scheduled", reason };
  };

  if (eventRow.provider_code !== "paystack" || eventRow.environment !== "sandbox") {
    await ctx.supabaseAdmin.from("pb_provider_webhook_inbox").update({ status: "ignored", processed_at: now, processing_started_at: null }).eq("id", inboxId);
    return { inboxId, outcome: "ignored_unsupported_route" };
  }
  if (["charge.refunded", "refund.processed"].includes(eventRow.event_type)) {
    const refundData = eventRow.payload?.data || {};
    const refundReference = String(refundData.transaction?.reference || refundData.reference || refundData.transaction_reference || "").trim();
    if (!refundReference) return await fail("refund_event_reference_missing");
    const { data: refundedIntent, error: refundLookupError } = await ctx.supabaseAdmin
      .from("pb_payment_intents")
      .select("id, reference, status, metadata")
      .eq("provider_code", "paystack")
      .eq("reference", refundReference)
      .maybeSingle();
    if (refundLookupError) return await fail("refund_intent_lookup_failed");
    if (!refundedIntent) return await fail("refund_payment_intent_not_found");

    const refundReview = {
      source: "signed_paystack_refund_webhook",
      eventType: eventRow.event_type,
      observedAt: now,
      providerRefundId: refundData.id == null ? null : String(refundData.id),
      amountMinor: refundData.amount == null ? null : String(refundData.amount),
      status: "manual_ledger_review_required"
    };
    const update = {
      metadata: { ...(refundedIntent.metadata || {}), refundReview }
    };
    if (!["reconciled", "failed", "expired", "cancelled"].includes(refundedIntent.status)) {
      Object.assign(update, { status: "reconciliation_pending" });
    }
    const { error: intentUpdateError } = await ctx.supabaseAdmin
      .from("pb_payment_intents").update(update).eq("id", refundedIntent.id);
    if (intentUpdateError) return await fail("refund_review_flag_failed");

    const { error: inboxUpdateError } = await ctx.supabaseAdmin.from("pb_provider_webhook_inbox").update({
      status: "processed", processed_at: now, processing_started_at: null,
      last_error: "refund_event_flagged_manual_review_no_automatic_ledger_reversal"
    }).eq("id", inboxId);
    if (inboxUpdateError) return await fail("refund_webhook_completion_failed");
    return { inboxId, outcome: "refund_flagged_for_manual_review", reference: refundReference };
  }

  if (eventRow.event_type !== "charge.success") {
    await ctx.supabaseAdmin.from("pb_provider_webhook_inbox").update({ status: "ignored", processed_at: now, processing_started_at: null }).eq("id", inboxId);
    return { inboxId, outcome: "ignored_event_type" };
  }

  const secretKey = Deno.env.get("PAYSTACK_SECRET_KEY") || "";
  if (!secretKey.startsWith("sk_test_")) return await fail("paystack_test_secret_not_configured");

  const payload = eventRow.payload || {};
  const eventData = payload.data || {};
  const reference = String(eventData.reference || "").trim();
  if (!reference) return await fail("webhook_reference_missing");

  const { data: intent, error: intentError } = await ctx.supabaseAdmin
    .from("pb_payment_intents")
    .select("id, reference, amount_minor, currency_code, provider_code, status, metadata")
    .eq("provider_code", "paystack")
    .eq("reference", reference)
    .maybeSingle();
  if (intentError) return await fail("payment_intent_lookup_failed");
  if (!intent) return await fail("payment_intent_not_found");

  // A signed refund webhook permanently blocks automatic re-posting. Refunds remain
  // in manual review until a separately approved reversal workflow exists.
  if (intent.metadata?.refundReview) {
    await ctx.supabaseAdmin.from("pb_provider_webhook_inbox").update({
      status: "processed", processed_at: now, processing_started_at: null,
      last_error: "refund_review_manual_only_payment_not_reposted"
    }).eq("id", inboxId);
    return { inboxId, outcome: "refund_review_manual_only", reference };
  }

  if (["paid", "reconciled"].includes(intent.status)) {
    await ctx.supabaseAdmin.from("pb_provider_webhook_inbox").update({ status: "processed", processed_at: now, processing_started_at: null, last_error: null }).eq("id", inboxId);
    return { inboxId, outcome: "already_paid" };
  }

  let providerResponse: Response;
  try {
    providerResponse = await fetch("https://api.paystack.co/transaction/verify/" + encodeURIComponent(reference), {
      headers: { Authorization: "Bearer " + secretKey },
      signal: AbortSignal.timeout(12000)
    });
  } catch {
    return await fail("provider_verification_network_error");
  }
  let providerBody: any;
  try { providerBody = await providerResponse.json(); } catch { providerBody = null; }
  if (!providerResponse.ok || providerBody?.status !== true || !providerBody?.data) {
    return await fail("provider_verification_api_error");
  }

  const verifiedData = providerBody.data;
  if (eventData.id !== undefined && verifiedData.id !== undefined &&
      String(eventData.id) !== String(verifiedData.id)) {
    return await fail("webhook_transaction_id_mismatch");
  }
  const evaluation = evaluatePaystackVerification(verifiedData, intent);
  const providerStatus = String(verifiedData.status || "").toLowerCase();
  const statusResolution = resolvePaystackIntentStatus(providerStatus, intent.status, evaluation.accepted);
  let nextStatus = statusResolution.status;
  if (evaluation.accepted) {
    const { data: postedLedgerId, error: postingError } = await ctx.supabaseAdmin.rpc("pb_post_verified_payment", {
      p_intent_id: intent.id,
      p_provider_transaction_id: String(verifiedData.id || ""),
      p_provider_reference: String(verifiedData.reference || ""),
      p_provider_currency: String(verifiedData.currency || ""),
      p_provider_amount_minor: String(verifiedData.amount || "")
    });
    if (postingError || !postedLedgerId) return await fail("verified_payment_ledger_posting_failed");
    nextStatus = "paid";
  }

  if (nextStatus !== intent.status && !evaluation.accepted) {
    const { error: updateError } = await ctx.supabaseAdmin.from("pb_payment_intents").update({
      status: nextStatus,
      metadata: {
        ...(intent.metadata || {}),
        lastProviderVerification: {
          source: "signed_paystack_webhook_and_provider_api",
          checkedAt: now,
          providerStatus: verifiedData.status,
          transactionId: verifiedData.id || null,
          reasons: evaluation.reasons
        }
      }
    }).eq("id", intent.id);
    if (updateError) return await fail("payment_intent_status_update_failed");
  }

  if (evaluation.accepted) {
    await ctx.supabaseAdmin.from("pb_provider_webhook_inbox").update({
      status: "processed", processed_at: now, processing_started_at: null, last_error: null
    }).eq("id", inboxId);
    return { inboxId, outcome: "payment_verified", reference };
  }
  if (statusResolution.terminal) {
    const reviewNote = statusResolution.outcome === "payment_requires_review"
      ? "provider_success_requires_manual_review:" + evaluation.reasons.join(",")
      : null;
    const { error: inboxUpdateError } = await ctx.supabaseAdmin.from("pb_provider_webhook_inbox").update({
      status: "processed", processed_at: now, processing_started_at: null,
      last_error: reviewNote
    }).eq("id", inboxId);
    if (inboxUpdateError) return await fail("webhook_inbox_completion_failed");
    return { inboxId, outcome: statusResolution.outcome, reference, reasons: evaluation.reasons };
  }
  return await fail("provider_transaction_not_final:" + providerStatus);
}

export default {
  fetch: withSupabase({ auth: "secret" }, async (req, ctx) => {
    if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);

    // Fail closed even when the retry queue is empty. A successful scheduler
    // invocation must not mask a missing or live-mode Paystack credential.
    const configuredPaystackKey = Deno.env.get("PAYSTACK_SECRET_KEY") || "";
    if (!configuredPaystackKey.startsWith("sk_test_")) {
      return reply({ error: "paystack_test_secret_not_configured" }, 503);
    }

    let body: Record<string, unknown>;
    try { body = await req.json(); } catch { return reply({ error: "invalid_json" }, 400); }

    const staleBefore = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    await ctx.supabaseAdmin.from("pb_provider_webhook_inbox").update({
      status: "failed",
      last_error: "processor_claim_expired_recoverable",
      available_at: new Date().toISOString(),
      processing_started_at: null
    }).eq("provider_code", "paystack").eq("environment", "sandbox")
      .eq("status", "processing").lt("processing_started_at", staleBefore);

    let ids: string[] = [];
    if (body.batch === true) {
      const { data, error } = await ctx.supabaseAdmin.from("pb_provider_webhook_inbox")
        .select("id").eq("provider_code", "paystack").eq("environment", "sandbox")
        .in("status", ["received", "failed"]).lte("available_at", new Date().toISOString())
        .order("received_at", { ascending: true }).limit(25);
      if (error) return reply({ error: "webhook_retry_queue_load_failed" }, 500);
      ids = (data || []).map((row: any) => row.id);
    } else {
      const id = String(body.inboxId || "");
      if (!/^[0-9a-f-]{36}$/i.test(id)) return reply({ error: "invalid_inbox_id_or_batch_required" }, 400);
      ids = [id];
    }

    const results = [];
    for (const id of ids) results.push(await processOne(ctx, id));
    return reply({ processed: results.length, results });
  })
};
