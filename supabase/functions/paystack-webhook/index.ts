/// <reference types="jsr:@supabase/functions-js/edge-runtime.d.ts" />
import { withSupabase } from "npm:@supabase/server";
import { verifyPaystackWebhookSignature } from "../_shared/paystack.js";

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}

function getSupabaseSecretKey() {
  try {
    const names = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    const envName = names.default;
    return envName ? Deno.env.get(envName) || "" : "";
  } catch {
    return "";
  }
}

export default {
  fetch: withSupabase({ auth: "none" }, async (req, ctx) => {
    if (req.method !== "POST") return reply({ error: "method_not_allowed" }, 405);
    const secretKey = Deno.env.get("PAYSTACK_SECRET_KEY") || "";
    if (secretKey.startsWith("sk_live_")) return reply({ error: "live_webhooks_not_enabled" }, 503);

    const rawBytes = new Uint8Array(await req.arrayBuffer());
    if (rawBytes.length === 0 || rawBytes.length > 262144) return reply({ error: "invalid_webhook_body_size" }, 413);
    const rawBody = new TextDecoder().decode(rawBytes);
    const signingSecret = Deno.env.get("PAYSTACK_WEBHOOK_SIGNING_SECRET") || "";
    const valid = await verifyPaystackWebhookSignature({
      rawBody: rawBytes,
      paystackSignature: req.headers.get("paystack-signature") || "",
      legacySignature: req.headers.get("x-paystack-signature") || "",
      signingSecret: signingSecret.startsWith("whsec_") ? signingSecret : "",
      secretKey: secretKey.startsWith("sk_test_") ? secretKey : ""
    });
    if (!valid) return reply({ error: "invalid_webhook_signature" }, 401);

    let event: Record<string, any>;
    try { event = JSON.parse(rawBody); }
    catch { return reply({ error: "invalid_json" }, 400); }

    const eventType = String(event.event || "").trim();
    const providerTransactionId = event?.data?.id;
    const reference = String(event?.data?.reference || "").trim();
    if (!/^[a-z][a-z0-9_.-]{2,80}$/.test(eventType)) return reply({ error: "invalid_event_type" }, 400);

    const eventIdentity = providerTransactionId !== undefined && providerTransactionId !== null
      ? String(providerTransactionId)
      : reference || Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", rawBytes))).map(v => v.toString(16).padStart(2, "0")).join("");
    const providerEventId = eventType + ":" + eventIdentity;

    const { data: inbox, error } = await ctx.supabaseAdmin
      .from("pb_provider_webhook_inbox")
      .insert({
        provider_code: "paystack",
        environment: "sandbox",
        provider_event_id: providerEventId,
        event_type: eventType,
        payload: event,
        signature_verified: true,
        status: "received",
        available_at: new Date().toISOString()
      })
      .select("id")
      .single();

    if (error?.code === "23505") return reply({ received: true, duplicate: true }, 200);
    if (error || !inbox) {
      console.error("paystack_webhook_inbox_insert_failed", error?.message || "unknown");
      return reply({ error: "webhook_persistence_failed_retry_delivery" }, 503);
    }

    const supabaseSecret = getSupabaseSecretKey();
    const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
    if (supabaseSecret && supabaseUrl) {
      const task = fetch(supabaseUrl + "/functions/v1/process-paystack-webhook", {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: supabaseSecret },
        body: JSON.stringify({ inboxId: inbox.id })
      }).then(async response => {
        if (!response.ok) console.error("paystack_webhook_processor_non_2xx", response.status);
      }).catch(error => console.error("paystack_webhook_processor_invoke_failed", String(error)));
      const runtime = globalThis as typeof globalThis & {
        EdgeRuntime?: { waitUntil(promise: Promise<unknown>): void };
      };
      if (runtime.EdgeRuntime?.waitUntil) runtime.EdgeRuntime.waitUntil(task);
      else await task;
    } else {
      console.error("paystack_webhook_processor_not_configured_inbox_retained", inbox.id);
    }

    return reply({ received: true, queued: true }, 200);
  })
};
