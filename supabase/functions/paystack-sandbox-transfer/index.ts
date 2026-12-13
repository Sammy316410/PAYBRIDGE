import { requireBusinessAccount } from "../_shared/merchant-auth.ts";
import { withSupabase } from "npm:@supabase/server";
import { consumeUserRateLimit } from "../_shared/rate-limit.ts";
import {
  validatePaystackSandboxFixture,
  parseSandboxTransferAmount,
  buildPaystackSandboxRecipientPayload,
  buildPaystackSandboxTransferPayload
} from "../_shared/paystack-transfers.js";

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}
async function providerRequest(path: string, secretKey: string, init: RequestInit = {}) {
  return await fetch("https://api.paystack.co" + path, {
    ...init,
    headers: {
      Authorization: "Bearer " + secretKey,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers || {})
    },
    signal: AbortSignal.timeout(12000)
  });
}
async function readProvider(response: Response) {
  try { return await response.json(); } catch { return null; }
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
  const withinRateLimit = await consumeUserRateLimit(ctx.supabaseAdmin, merchantId, "paystack-sandbox-transfer", 5, 60);
  if (!withinRateLimit) return reply({ error: "rate_limit_exceeded", retryAfterSeconds: 60 }, 429);

  // This function intentionally refuses live credentials. It is a sandbox-only test fixture.
  const secretKey = Deno.env.get("PAYSTACK_SECRET_KEY") || "";
  if (!secretKey.startsWith("sk_test_")) return reply({ error: "paystack_sandbox_not_configured" }, 503);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return reply({ error: "invalid_json" }, 400); }
  const action = String(body.action || "");
  if (!["resolve", "send", "verify"].includes(action)) return reply({ error: "unsupported_action" }, 400);

  let fixture;
  try {
    fixture = validatePaystackSandboxFixture({
      countryCode: body.countryCode,
      currencyCode: body.currencyCode,
      bankCode: body.bankCode,
      accountNumber: body.accountNumber
    });
  } catch (error) {
    return reply({ error: error instanceof Error ? error.message : "sandbox_fixture_required" }, 400);
  }

  if (action === "resolve") {
    try {
      const url = "/bank/resolve?account_number=" + encodeURIComponent(fixture.accountNumber) +
        "&bank_code=" + encodeURIComponent(fixture.bankCode);
      const response = await providerRequest(url, secretKey);
      const data = await readProvider(response);
      if (!response.ok || data?.status !== true || !data?.data?.account_name) {
        return reply({ error: "paystack_recipient_verification_failed", providerMessage: data?.message || null }, 422);
      }
      return reply({
        verified: true,
        accountName: String(data.data.account_name),
        accountNumber: fixture.accountNumber,
        bankCode: fixture.bankCode,
        bankName: fixture.bankName,
        countryCode: fixture.countryCode,
        currencyCode: fixture.currencyCode,
        environment: "sandbox"
      });
    } catch {
      return reply({ error: "paystack_recipient_verification_unavailable" }, 502);
    }
  }

  const idempotencyKey = String(body.idempotencyKey || "").trim();
  if (!/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)) return reply({ error: "valid_idempotency_key_required" }, 400);
  const scope = "paystack_sandbox_transfer:" + merchantId;

  if (action === "verify") {
    const { data: existing, error } = await ctx.supabaseAdmin.from("pb_idempotency_records")
      .select("request_hash,response_status,response_body")
      .eq("scope", scope).eq("idempotency_key", idempotencyKey).maybeSingle();
    if (error) return reply({ error: "transfer_lookup_failed" }, 500);
    if (!existing?.response_body?.reference) return reply({ error: "sandbox_transfer_not_found" }, 404);
    const reference = String(existing.response_body.reference);
    try {
      const response = await providerRequest("/transfer/verify/" + encodeURIComponent(reference), secretKey);
      const data = await readProvider(response);
      if (!response.ok || data?.status !== true || !data?.data) {
        return reply({ error: "paystack_transfer_verification_unavailable", status: existing.response_body.status || "unknown" }, 502);
      }
      const providerAmount = Number(data.data.amount || 0);
      const providerCurrency = String(data.data.currency || "").toUpperCase();
      const providerReference = String(data.data.reference || "");
      const expectedAmount = Number(existing.response_body.amount || 0);
      const exactMatch = providerReference === reference && providerCurrency === "NGN" &&
        Number.isSafeInteger(providerAmount) && providerAmount === expectedAmount;
      const verified = {
        status: exactMatch ? String(data.data.status || "unknown").toLowerCase() : "review",
        reference,
        amount: providerAmount,
        currency: providerCurrency || "NGN",
        environment: "sandbox",
        provider: "paystack",
        ...(exactMatch ? {} : { error: "provider_verification_mismatch" }),
        message: "Provider status retrieved. No PAYBRIDGE wallet balance was changed."
      };
      await ctx.supabaseAdmin.from("pb_idempotency_records")
        .update({ response_status: 200, response_body: verified })
        .eq("scope", scope).eq("idempotency_key", idempotencyKey);
      return reply(verified);
    } catch {
      return reply({ error: "paystack_transfer_verification_unavailable" }, 502);
    }
  }

  let amountMinor: string;
  try { amountMinor = parseSandboxTransferAmount(body.amount); }
  catch (error) { return reply({ error: error instanceof Error ? error.message : "invalid_sandbox_amount" }, 400); }

  const requestHash = await sha256(JSON.stringify({
    amountMinor, countryCode: fixture.countryCode, currencyCode: fixture.currencyCode,
    bankCode: fixture.bankCode, accountNumber: fixture.accountNumber, environment: "sandbox"
  }));
  const { data: existing, error: lookupError } = await ctx.supabaseAdmin.from("pb_idempotency_records")
    .select("request_hash,response_status,response_body")
    .eq("scope", scope).eq("idempotency_key", idempotencyKey).maybeSingle();
  if (lookupError) return reply({ error: "transfer_idempotency_lookup_failed" }, 500);
  if (existing) {
    if (existing.request_hash !== requestHash) return reply({ error: "idempotency_key_reused_with_different_request" }, 409);
    return reply(existing.response_body || { status: "processing", message: "The original request is still being processed." }, existing.response_status || 202);
  }

  const reference = "PBX-" + crypto.randomUUID().replaceAll("-", "").toUpperCase();
  const initial = { status: "processing", reference, amount: Number(amountMinor), currency: "NGN", environment: "sandbox" };
  const { error: insertError } = await ctx.supabaseAdmin.from("pb_idempotency_records").insert({
    scope, idempotency_key: idempotencyKey, request_hash: requestHash,
    response_status: 202, response_body: initial
  });
  if (insertError) {
    if (insertError.code === "23505") return reply({ error: "transfer_request_already_started_retry_with_same_key" }, 409);
    return reply({ error: "transfer_idempotency_record_failed" }, 500);
  }

  const saveResult = async (result: Record<string, unknown>, status = 200) => {
    const { error } = await ctx.supabaseAdmin.from("pb_idempotency_records")
      .update({ response_status: status, response_body: result })
      .eq("scope", scope).eq("idempotency_key", idempotencyKey);
    return !error;
  };

  try {
    const resolveResponse = await providerRequest(
      "/bank/resolve?account_number=" + encodeURIComponent(fixture.accountNumber) +
      "&bank_code=" + encodeURIComponent(fixture.bankCode), secretKey
    );
    const resolved = await readProvider(resolveResponse);
    if (!resolveResponse.ok || resolved?.status !== true || !resolved?.data?.account_name) {
      const failure = { status: "failed", reference, error: "paystack_recipient_verification_failed", environment: "sandbox" };
      await saveResult(failure, 422);
      return reply(failure, 422);
    }

    const recipientResponse = await providerRequest("/transferrecipient", secretKey, {
      method: "POST",
      body: JSON.stringify(buildPaystackSandboxRecipientPayload(resolved.data.account_name))
    });
    const recipient = await readProvider(recipientResponse);
    if (!recipientResponse.ok || recipient?.status !== true || !recipient?.data?.recipient_code) {
      const failure = { status: "failed", reference, error: "paystack_recipient_creation_failed", providerMessage: recipient?.message || null, environment: "sandbox" };
      await saveResult(failure, 502);
      return reply(failure, 502);
    }

    const transferPayload = buildPaystackSandboxTransferPayload({
      amountMinor, recipientCode: recipient.data.recipient_code, reference
    });
    const transferResponse = await providerRequest("/transfer", secretKey, {
      method: "POST", body: JSON.stringify(transferPayload)
    });
    const transfer = await readProvider(transferResponse);
    if (!transferResponse.ok || transfer?.status !== true || !transfer?.data) {
      const failure = { status: "failed", reference, error: "paystack_sandbox_transfer_rejected", providerMessage: transfer?.message || null, environment: "sandbox" };
      await saveResult(failure, 502);
      return reply(failure, 502);
    }

    const providerAmount = Number(transfer.data.amount || 0);
    const providerCurrency = String(transfer.data.currency || "").toUpperCase();
    const providerReference = String(transfer.data.reference || "");
    const exactMatch = providerReference === reference && providerCurrency === "NGN" &&
      Number.isSafeInteger(providerAmount) && providerAmount === Number(amountMinor);
    const result = {
      status: exactMatch ? String(transfer.data.status || "unknown").toLowerCase() : "review",
      reference,
      amount: providerAmount,
      currency: providerCurrency || "NGN",
      providerTransferCode: transfer.data.transfer_code || null,
      environment: "sandbox",
      provider: "paystack",
      ...(exactMatch ? {} : { error: "provider_response_mismatch" }),
      message: "Paystack sandbox response received. No PAYBRIDGE wallet balance was changed."
    };
    const saved = await saveResult(result, 200);
    if (!saved) return reply({ ...result, status: "unknown", error: "provider_response_received_but_status_persistence_failed" }, 202);
    return reply(result);
  } catch {
    const unknown = {
      status: "unknown", reference, amount: Number(amountMinor), currency: "NGN",
      environment: "sandbox", error: "provider_response_unknown_verify_before_retry"
    };
    await saveResult(unknown, 202);
    return reply(unknown, 202);
  }
});

export default {
  fetch(req: Request) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(req) });
    return handler(req);
  }
};
