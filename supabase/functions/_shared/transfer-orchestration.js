// Sandbox bank-transfer orchestration: debit-first, with explicit state and recovery.
//
// A Paystack transfer and a PAYBRIDGE ledger posting live in two different systems, so
// they can never be one atomic operation. This module does NOT claim atomicity. It uses
// an orchestration pattern instead:
//
//   1. Persist an idempotency record (state "processing").
//   2. Post the wallet debit as a "hold" through the idempotent ledger RPC.
//   3. Call the provider.
//   4. Settle: success keeps the debit; a definitive failure posts a compensating credit;
//      pending / unknown / mismatch keeps the debit held for review or recovery.
//   5. "verify" is the recovery path. It re-reads the provider's authoritative status and
//      settles interrupted requests. Every ledger posting uses a key derived from the
//      transfer's idempotency key, so retries, repeats and concurrent recoveries can never
//      post a debit or a reversal twice.
//
// Invariants this module maintains:
//   - A transfer is never marked "success" unless its wallet debit exists in the ledger.
//   - A wallet debit is never left without a recorded outcome: it is either confirmed
//     (success), reversed (failed), or visibly held (pending / unknown / review).
//   - A reversal is only ever posted for a debit that is known to exist.
//
// The wallet reversal is posted as a sandbox top-up whose counterparty and note say
// "Reversal of <reference>". The ledger has no dedicated reversal operation yet.

export const TRANSFER_STALE_MS = 90_000;

const FAILURE_STATES = new Set(["failed", "reversed", "rejected", "abandoned", "blocked", "cancelled", "canceled"]);

/** Map any provider transfer status onto success, failed or pending. */
export function classifyProviderStatus(status) {
  const value = String(status || "").toLowerCase();
  if (["success", "processed", "completed"].includes(value)) return "success";
  if (FAILURE_STATES.has(value)) return "failed";
  return "pending";
}

async function sha256Hex(value) {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

/** Derive stable, ledger-safe keys for the debit and the reversal of one transfer. */
export async function deriveTransferLedgerKeys(scope, idempotencyKey, reference) {
  const hash = (await sha256Hex(String(scope) + "|" + String(idempotencyKey))).slice(0, 40);
  const suffix = String(reference).replace(/^PBX-/, "");
  return {
    debitKey: "tfdebit_" + hash,
    reversalKey: "tfrev_" + hash,
    debitReference: String(reference),
    reversalReference: "PBXR-" + suffix
  };
}

/** True when the record needs no further provider or ledger work. */
export function isTransferSettled(body) {
  if (!body) return false;
  if (body.status === "success" && body.walletDebit === "posted") return true;
  if (body.status === "failed" && ["reversed", "not_debited"].includes(body.walletDebit)) return true;
  return false;
}

function isInsufficient(error) {
  return error?.code === "insufficient_balance" || /insufficient/i.test(String(error?.message || ""));
}

/**
 * @param {any} deps
 *   store:    { get(scope,key), insert(scope,key,hash,status,body) -> "ok"|"duplicate"|"error", update(scope,key,status,body) -> boolean }
 *   wallet:   { debit(entry), credit(entry) }  (idempotent; debit throws {code:"insufficient_balance"} when funds are short)
 *   provider: { resolveAccount(), createRecipient(payload), transfer(payload), verifyTransfer(reference) }
 */
export function createTransferOrchestrator(deps) {
  const { store, wallet, provider, buildRecipientPayload, buildTransferPayload } = deps;
  const now = deps.now || (() => Date.now());
  const staleMs = deps.staleMs ?? TRANSFER_STALE_MS;

  async function save(scope, key, status, body) {
    try { return await store.update(scope, key, status, body); } catch { return false; }
  }

  async function buildContext(scope, idempotencyKey, body) {
    const keys = await deriveTransferLedgerKeys(scope, idempotencyKey, body.reference);
    const amountMinor = String(body.amount);
    return {
      debit: {
        idempotencyKey: keys.debitKey, reference: keys.debitReference, amountMinor,
        counterparty: "Paystack sandbox transfer", note: "Sandbox bank transfer " + body.reference
      },
      reversal: {
        idempotencyKey: keys.reversalKey, reference: keys.reversalReference, amountMinor,
        counterparty: "Reversal of " + body.reference, note: "Reversal of failed sandbox transfer " + body.reference
      }
    };
  }

  // Idempotent: posts the debit if it does not exist, otherwise replays the original.
  // Returns "posted", or "absent" when funds are short (which proves no debit exists).
  async function ensureDebit(ctx) {
    try { await wallet.debit(ctx.debit); return "posted"; }
    catch (error) { if (isInsufficient(error)) return "absent"; throw error; }
  }

  // Compensating credit, only ever posted against a debit confirmed to exist.
  async function reverse(ctx) {
    if ((await ensureDebit(ctx)) === "absent") return "not_debited";
    await wallet.credit(ctx.reversal);
    return "reversed";
  }

  async function failAndReverse(ctx, body, error) {
    try {
      const walletDebit = await reverse(ctx);
      return {
        ...body, status: "failed", walletDebit, error,
        message: walletDebit === "reversed"
          ? "Transfer failed. The held sandbox debit was reversed."
          : "Transfer failed. No wallet debit was posted."
      };
    } catch {
      return {
        ...body, status: "failed", walletDebit: "reversal_pending", error,
        message: "Transfer failed, but the wallet reversal could not be confirmed. Check status to retry safely."
      };
    }
  }

  async function applyProviderResult(ctx, body, data) {
    const providerAmount = Number(data?.amount || 0);
    const providerCurrency = String(data?.currency || "").toUpperCase();
    const providerReference = String(data?.reference || "");
    const next = {
      ...body,
      providerTransferCode: data?.transfer_code || body.providerTransferCode || null,
      providerStatus: String(data?.status || "unknown").toLowerCase()
    };
    const exact = providerReference === body.reference && providerCurrency === "NGN" &&
      Number.isSafeInteger(providerAmount) && providerAmount === Number(body.amount);
    if (!exact) {
      return {
        ...next, status: "review", error: "provider_response_mismatch",
        message: "The provider response did not match this transfer. The sandbox debit stays held for review."
      };
    }
    const outcome = classifyProviderStatus(data?.status);
    if (outcome === "success") {
      if ((await ensureDebit(ctx)) === "absent") {
        return {
          ...next, status: "review", walletDebit: "review", error: "wallet_debit_missing_after_provider_success",
          message: "The provider reports success but no wallet debit could be confirmed. Flagged for review."
        };
      }
      return { ...next, status: "success", walletDebit: "posted", error: undefined, message: "Transfer completed. The sandbox wallet debit is confirmed." };
    }
    if (outcome === "failed") return failAndReverse(ctx, next, "provider_transfer_failed");
    return {
      ...next, status: "pending",
      message: "The provider has not confirmed completion. The sandbox debit is held; check status to settle."
    };
  }

  function httpStatusFor(body) {
    if (body.status === "success" || body.status === "failed") return 200;
    return 202;
  }

  /** Start (or replay) one transfer. Returns { status, body } for the HTTP layer. */
  async function send({ scope, idempotencyKey, requestHash, amountMinor, newReference }) {
    const existing = await store.get(scope, idempotencyKey);
    if (existing) {
      if (existing.request_hash !== requestHash) {
        return { status: 409, body: { error: "idempotency_key_reused_with_different_request" } };
      }
      return {
        status: existing.response_status || 202,
        body: existing.response_body || { status: "processing", message: "The original request is still being processed." }
      };
    }

    const initial = {
      status: "processing", reference: newReference, amount: Number(amountMinor), currency: "NGN",
      environment: "sandbox", provider: "paystack", walletDebit: "not_debited",
      startedAt: new Date(now()).toISOString()
    };
    const inserted = await store.insert(scope, idempotencyKey, requestHash, 202, initial);
    if (inserted === "duplicate") return { status: 409, body: { error: "transfer_request_already_started_retry_with_same_key" } };
    if (inserted !== "ok") return { status: 500, body: { error: "transfer_idempotency_record_failed" } };

    const ctx = await buildContext(scope, idempotencyKey, initial);

    // Step 1: hold the funds.
    try {
      await wallet.debit(ctx.debit);
    } catch (error) {
      if (isInsufficient(error)) {
        const body = { ...initial, status: "failed", error: "insufficient_sandbox_balance", message: "Your available sandbox balance is too low. Nothing was sent." };
        await save(scope, idempotencyKey, 409, body);
        return { status: 409, body };
      }
      const body = {
        ...initial, status: "failed", walletDebit: "reversal_pending", error: "wallet_debit_unconfirmed",
        message: "The wallet debit could not be confirmed, so nothing was sent to the provider. Check status to settle safely."
      };
      await save(scope, idempotencyKey, 502, body);
      return { status: 502, body };
    }
    const held = { ...initial, walletDebit: "posted" };
    await save(scope, idempotencyKey, 202, held);

    // Step 2: call the provider. Only the final transfer call can leave an uncertain outcome.
    let stage = "resolve";
    let result;
    try {
      const resolved = await provider.resolveAccount();
      if (!resolved?.ok) {
        result = await failAndReverse(ctx, held, "paystack_recipient_verification_failed");
      } else {
        stage = "recipient";
        const recipient = await provider.createRecipient(buildRecipientPayload(resolved.accountName));
        if (!recipient?.ok) {
          result = await failAndReverse(ctx, { ...held, providerMessage: recipient?.message || null }, "paystack_recipient_creation_failed");
        } else {
          const payload = buildTransferPayload({ amountMinor, recipientCode: recipient.code, reference: newReference });
          stage = "transfer";
          const transfer = await provider.transfer(payload);
          if (transfer?.ok) {
            result = await applyProviderResult(ctx, held, transfer.data);
          } else if (transfer?.ambiguous) {
            result = { ...held, status: "unknown", error: "provider_response_unknown_verify_before_retry", message: "The provider response was uncertain. The sandbox debit is held; check status before retrying." };
          } else {
            result = await failAndReverse(ctx, { ...held, providerMessage: transfer?.message || null }, "paystack_sandbox_transfer_rejected");
          }
        }
      }
    } catch {
      result = stage === "transfer"
        ? { ...held, status: "unknown", error: "provider_response_unknown_verify_before_retry", message: "The provider response was uncertain. The sandbox debit is held; check status before retrying." }
        : await failAndReverse(ctx, held, "paystack_unavailable_before_transfer");
    }

    const code = httpStatusFor(result);
    const persisted = await save(scope, idempotencyKey, code, result);
    return { status: code, body: persisted ? result : { ...result, persisted: false } };
  }

  /** Recovery and status check. Safe to call any number of times. */
  async function verify({ scope, idempotencyKey }) {
    const existing = await store.get(scope, idempotencyKey);
    const body = existing?.response_body;
    if (!body?.reference) return { status: 404, body: { error: "sandbox_transfer_not_found" } };
    if (isTransferSettled(body)) return { status: 200, body: { ...body, settled: true } };

    const ctx = await buildContext(scope, idempotencyKey, body);

    // A failed transfer whose reversal never completed: finish the reversal.
    if (body.status === "failed" && body.walletDebit === "reversal_pending") {
      const settled = await failAndReverse(ctx, body, body.error || "provider_transfer_failed");
      await save(scope, idempotencyKey, 200, settled);
      return { status: 200, body: settled };
    }

    let response;
    try { response = await provider.verifyTransfer(body.reference); }
    catch { return { status: 502, body: { error: "paystack_transfer_verification_unavailable", status: body.status, walletDebit: body.walletDebit } }; }

    if (response?.notFound) {
      const age = now() - Date.parse(body.startedAt || "");
      const interrupted = ["processing", "unknown"].includes(body.status);
      if (interrupted && Number.isFinite(age) && age >= staleMs) {
        // The provider never saw this transfer, so the held debit is safe to reverse.
        const failed = await failAndReverse(ctx, body, "provider_never_received_transfer");
        await save(scope, idempotencyKey, 200, failed);
        return { status: 200, body: failed };
      }
      return { status: 200, body: { ...body, message: "The provider has no record of this transfer yet. Check again shortly." } };
    }
    if (!response?.ok || !response?.data) {
      return { status: 502, body: { error: "paystack_transfer_verification_unavailable", status: body.status, walletDebit: body.walletDebit } };
    }

    const settled = await applyProviderResult(ctx, body, response.data);
    await save(scope, idempotencyKey, httpStatusFor(settled), settled);
    return { status: 200, body: settled };
  }

  return { send, verify };
}
