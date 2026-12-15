import { requireBusinessAccount } from "../_shared/merchant-auth.ts";
import { withSupabase } from "npm:@supabase/server";
import { consumeUserRateLimit } from "../_shared/rate-limit.ts";
import {
  validatePaystackSandboxFixture,
  parseSandboxTransferAmount,
  buildPaystackSandboxRecipientPayload,
  buildPaystackSandboxTransferPayload
} from "../_shared/paystack-transfers.js";
import { createTransferOrchestrator } from "../_shared/transfer-orchestration.js";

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
  // Resolve, send and status checks share one budget; recovery needs a few retries.
  const withinRateLimit = await consumeUserRateLimit(ctx.supabaseAdmin, merchantId, "paystack-sandbox-transfer", 12, 60);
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

  const resolveUrl = "/bank/resolve?account_number=" + encodeURIComponent(fixture.accountNumber) +
    "&bank_code=" + encodeURIComponent(fixture.bankCode);

  if (action === "resolve") {
    try {
      const response = await providerRequest(resolveUrl, secretKey);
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

  // Idempotency records and wallet postings are keyed by the merchant, never by the client.
  const store = {
    async get(recordScope: string, key: string) {
      const { data, error } = await ctx.supabaseAdmin.from("pb_idempotency_records")
        .select("request_hash,response_status,response_body")
        .eq("scope", recordScope).eq("idempotency_key", key).maybeSingle();
      if (error) throw new Error("transfer_lookup_failed");
      return data;
    },
    async insert(recordScope: string, key: string, requestHash: string, status: number, responseBody: unknown) {
      const { error } = await ctx.supabaseAdmin.from("pb_idempotency_records").insert({
        scope: recordScope, idempotency_key: key, request_hash: requestHash,
        response_status: status, response_body: responseBody
      });
      if (!error) return "ok";
      return error.code === "23505" ? "duplicate" : "error";
    },
    async update(recordScope: string, key: string, status: number, responseBody: unknown) {
      const { error } = await ctx.supabaseAdmin.from("pb_idempotency_records")
        .update({ response_status: status, response_body: responseBody })
        .eq("scope", recordScope).eq("idempotency_key", key);
      return !error;
    }
  };

  async function postWallet(operation: string, entry: { idempotencyKey: string; reference: string; amountMinor: string; counterparty: string; note: string }) {
    const { data, error } = await ctx.supabaseAdmin.rpc("pb_post_sandbox_wallet_operation", {
      p_user_id: merchantId,
      p_operation: operation,
      p_amount_minor: entry.amountMinor,
      p_currency_code: "NGN",
      p_idempotency_key: entry.idempotencyKey,
      p_reference: entry.reference,
      p_counterparty: entry.counterparty,
      p_note: entry.note
    });
    if (error) {
      const message = String(error.message || "");
      throw Object.assign(new Error(message), { code: message.includes("insufficient_sandbox_balance") ? "insufficient_balance" : "wallet_error" });
    }
    if (data?.status !== "posted") throw Object.assign(new Error("wallet_transaction_not_posted"), { code: "wallet_error" });
    return data;
  }
  async function reverseWallet(entry: any, originalReference: string) {
    const { data, error } = await ctx.supabaseAdmin.rpc("pb_reverse_sandbox_wallet_debit", {
      p_user_id: merchantId,
      p_account_type: "business",
      p_original_reference: originalReference,
      p_idempotency_key: entry.idempotencyKey,
      p_reversal_reference: entry.reference,
      p_note: entry.note
    });
    if (error) throw new Error(String(error.message || "sandbox_reversal_failed"));
    if (data?.status !== "posted") throw new Error("sandbox_reversal_not_posted");
    return data;
  }
  const wallet = {
    debit: (entry: any) => postWallet("sandbox_send", entry),
    reverse: reverseWallet
  };

  const provider = {
    async resolveAccount() {
      const response = await providerRequest(resolveUrl, secretKey);
      const data = await readProvider(response);
      return { ok: response.ok && data?.status === true && Boolean(data?.data?.account_name), accountName: String(data?.data?.account_name || "") };
    },
    async createRecipient(payload: unknown) {
      const response = await providerRequest("/transferrecipient", secretKey, { method: "POST", body: JSON.stringify(payload) });
      const data = await readProvider(response);
      return { ok: response.ok && data?.status === true && Boolean(data?.data?.recipient_code), code: data?.data?.recipient_code, message: data?.message || null };
    },
    async transfer(payload: unknown) {
      const response = await providerRequest("/transfer", secretKey, { method: "POST", body: JSON.stringify(payload) });
      const data = await readProvider(response);
      return {
        ok: response.ok && data?.status === true && Boolean(data?.data),
        data: data?.data,
        message: data?.message || null,
        // A 5xx may mean the provider created the transfer anyway, so the outcome is unknown.
        ambiguous: response.status >= 500
      };
    },
    async verifyTransfer(reference: string) {
      const response = await providerRequest("/transfer/verify/" + encodeURIComponent(reference), secretKey);
      const data = await readProvider(response);
      return { ok: response.ok && data?.status === true && Boolean(data?.data), notFound: response.status === 404, data: data?.data };
    }
  };

  const orchestrator = createTransferOrchestrator({
    store, wallet, provider,
    buildRecipientPayload: buildPaystackSandboxRecipientPayload,
    buildTransferPayload: buildPaystackSandboxTransferPayload
  });

  try {
    if (action === "verify") {
      const result = await orchestrator.verify({ scope, idempotencyKey });
      return reply(result.body, result.status);
    }

    let amountMinor: string;
    try { amountMinor = parseSandboxTransferAmount(body.amount); }
    catch (error) { return reply({ error: error instanceof Error ? error.message : "invalid_sandbox_amount" }, 400); }

    const requestHash = await sha256(JSON.stringify({
      amountMinor, countryCode: fixture.countryCode, currencyCode: fixture.currencyCode,
      bankCode: fixture.bankCode, accountNumber: fixture.accountNumber, environment: "sandbox"
    }));
    const result = await orchestrator.send({
      scope, idempotencyKey, requestHash, amountMinor,
      newReference: "PBX-" + crypto.randomUUID().replaceAll("-", "").toUpperCase()
    });
    return reply(result.body, result.status);
  } catch {
    return reply({ error: "transfer_service_error_retry_with_same_key" }, 500);
  }
});

export default {
  fetch(req: Request) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(req) });
    return handler(req);
  }
};
