import test from "node:test";
import assert from "node:assert/strict";
import {
  createTransferOrchestrator,
  classifyProviderStatus,
  deriveTransferLedgerKeys,
  isTransferSettled,
  TRANSFER_STALE_MS
} from "../supabase/functions/_shared/transfer-orchestration.js";

const SCOPE = "paystack_sandbox_transfer:merchant-1";
const KEY = "pbx-0123456789abcdef0123";
const HASH = "hash-a";
const REF = "PBX-0123456789ABCDEF0123456789ABCDEF";

// ---- in-memory fakes -------------------------------------------------------
function makeWorld({ balance = 50000 } = {}) {
  const records = new Map();
  const ledger = new Map(); // idempotencyKey -> { operation, amountMinor }
  const world = {
    balance,
    clock: 1_000_000,
    calls: { transfer: 0, verify: 0, debit: 0, reversal: 0 },
    behaviour: {
      resolve: () => ({ ok: true, accountName: "Test Recipient" }),
      recipient: () => ({ ok: true, code: "RCP_test123" }),
      transfer: entry => ({ ok: true, data: { reference: entry.reference, amount: Number(entry.amount), currency: "NGN", status: "success", transfer_code: "TRF_1" } }),
      verify: () => ({ ok: false, notFound: true }),
      walletFault: null // "throw-after-apply" | "throw-before-apply"
    },
    records,
    ledger
  };
  function post(operation, entry, originalReference = null) {
    if (world.behaviour.walletFault === "throw-before-apply") { world.behaviour.walletFault = null; throw new Error("network down"); }
    if (ledger.has(entry.idempotencyKey)) return { status: "posted", replayed: true };
    const amount = Number(entry.amountMinor);
    if (operation === "sandbox_send") {
      if (world.balance < amount) throw Object.assign(new Error("insufficient_sandbox_balance"), { code: "insufficient_balance" });
      world.balance -= amount;
    } else {
      world.balance += amount;
    }
    ledger.set(entry.idempotencyKey, { operation, amountMinor: entry.amountMinor, reference: entry.reference, originalReference });
    if (world.behaviour.walletFault === "throw-after-apply") { world.behaviour.walletFault = null; throw new Error("response lost"); }
    return { status: "posted", replayed: false };
  }
  const orchestrator = createTransferOrchestrator({
    now: () => world.clock,
    store: {
      async get(scope, key) { return records.get(scope + "|" + key) || null; },
      async insert(scope, key, hash, status, body) {
        const id = scope + "|" + key;
        if (records.has(id)) return "duplicate";
        records.set(id, { request_hash: hash, response_status: status, response_body: body });
        return "ok";
      },
      async update(scope, key, status, body) {
        if (world.failUpdates) return false;
        const id = scope + "|" + key;
        const current = records.get(id);
        if (!current) return false;
        records.set(id, { ...current, response_status: status, response_body: body });
        return true;
      }
    },
    wallet: {
      async debit(entry) { world.calls.debit += 1; return post("sandbox_send", entry); },
      async reverse(entry, originalReference) { world.calls.reversal += 1; return post("sandbox_reversal", entry, originalReference); }
    },
    provider: {
      async resolveAccount() { return world.behaviour.resolve(); },
      async createRecipient(payload) { return world.behaviour.recipient(payload); },
      async transfer(payload) { world.calls.transfer += 1; return world.behaviour.transfer(payload); },
      async verifyTransfer(reference) { world.calls.verify += 1; return world.behaviour.verify(reference); }
    },
    buildRecipientPayload: name => ({ name }),
    buildTransferPayload: ({ amountMinor, recipientCode, reference }) => ({ amount: amountMinor, recipient: recipientCode, reference })
  });
  world.send = (overrides = {}) => orchestrator.send({ scope: SCOPE, idempotencyKey: KEY, requestHash: HASH, amountMinor: "10000", newReference: REF, ...overrides });
  world.verify = () => orchestrator.verify({ scope: SCOPE, idempotencyKey: KEY });
  world.record = () => records.get(SCOPE + "|" + KEY)?.response_body;
  return world;
}

// ---- helpers ---------------------------------------------------------------
test("classifies provider statuses", () => {
  assert.equal(classifyProviderStatus("success"), "success");
  assert.equal(classifyProviderStatus("SUCCESS"), "success");
  for (const status of ["failed", "reversed", "rejected", "abandoned", "blocked", "cancelled"]) assert.equal(classifyProviderStatus(status), "failed");
  for (const status of ["pending", "otp", "received", "processing", "", undefined]) assert.equal(classifyProviderStatus(status), "pending");
});

test("derives stable ledger-safe keys per transfer", async () => {
  const a = await deriveTransferLedgerKeys(SCOPE, KEY, REF);
  const b = await deriveTransferLedgerKeys(SCOPE, KEY, REF);
  const other = await deriveTransferLedgerKeys("paystack_sandbox_transfer:merchant-2", KEY, REF);
  assert.deepEqual(a, b);
  assert.notEqual(a.debitKey, other.debitKey);
  assert.match(a.debitKey, /^[A-Za-z0-9_-]{12,100}$/);
  assert.match(a.reversalKey, /^[A-Za-z0-9_-]{12,100}$/);
  assert.match(a.reversalReference, /^[A-Za-z0-9_-]{10,120}$/);
  assert.notEqual(a.debitKey, a.reversalKey);
  assert.notEqual(a.debitReference, a.reversalReference);
});

test("settled means success with a posted debit, or failure with the debit reversed or never posted", () => {
  assert.equal(isTransferSettled({ status: "success", walletDebit: "posted" }), true);
  assert.equal(isTransferSettled({ status: "failed", walletDebit: "reversed" }), true);
  assert.equal(isTransferSettled({ status: "failed", walletDebit: "not_debited" }), true);
  assert.equal(isTransferSettled({ status: "failed", walletDebit: "reversal_pending" }), false);
  assert.equal(isTransferSettled({ status: "pending", walletDebit: "posted" }), false);
  assert.equal(isTransferSettled({ status: "success", walletDebit: "not_debited" }), false);
  assert.equal(isTransferSettled(null), false);
});

// ---- successful transfer ---------------------------------------------------
test("successful transfer debits the wallet exactly once and records the outcome", async () => {
  const world = makeWorld();
  const result = await world.send();
  assert.equal(result.status, 200);
  assert.equal(result.body.status, "success");
  assert.equal(result.body.walletDebit, "posted");
  assert.equal(world.balance, 40000);
  assert.equal(world.calls.transfer, 1);
  assert.equal(world.ledger.size, 1);
  assert.equal(world.record().status, "success");
  assert.equal(isTransferSettled(world.record()), true);
});

// ---- failed transfers ------------------------------------------------------
test("provider rejection reverses the held debit and leaves the balance unchanged", async () => {
  const world = makeWorld();
  world.behaviour.transfer = () => ({ ok: false, ambiguous: false, message: "Rejected" });
  const result = await world.send();
  assert.equal(result.body.status, "failed");
  assert.equal(result.body.walletDebit, "reversed");
  assert.equal(result.body.error, "paystack_sandbox_transfer_rejected");
  assert.equal(world.balance, 50000);
  assert.equal(world.ledger.size, 2);
  assert.equal(isTransferSettled(world.record()), true);
});

test("provider reporting a failed transfer status reverses the debit", async () => {
  const world = makeWorld();
  world.behaviour.transfer = entry => ({ ok: true, data: { reference: entry.reference, amount: 10000, currency: "NGN", status: "failed" } });
  const result = await world.send();
  assert.equal(result.body.status, "failed");
  assert.equal(result.body.walletDebit, "reversed");
  assert.equal(world.balance, 50000);
});

test("failure before the transfer call (recipient lookup unavailable) reverses the debit", async () => {
  const world = makeWorld();
  world.behaviour.resolve = () => { throw new Error("timeout"); };
  const result = await world.send();
  assert.equal(result.body.status, "failed");
  assert.equal(result.body.walletDebit, "reversed");
  assert.equal(world.calls.transfer, 0);
  assert.equal(world.balance, 50000);
});

test("failed recipient verification reverses the debit without calling the transfer endpoint", async () => {
  const world = makeWorld();
  world.behaviour.resolve = () => ({ ok: false });
  const result = await world.send();
  assert.equal(result.body.error, "paystack_recipient_verification_failed");
  assert.equal(result.body.walletDebit, "reversed");
  assert.equal(world.calls.transfer, 0);
  assert.equal(world.balance, 50000);
});

test("insufficient balance never reaches the provider and posts nothing", async () => {
  const world = makeWorld({ balance: 5000 });
  const result = await world.send();
  assert.equal(result.status, 409);
  assert.equal(result.body.error, "insufficient_sandbox_balance");
  assert.equal(world.calls.transfer, 0);
  assert.equal(world.ledger.size, 0);
  assert.equal(world.balance, 5000);
  assert.equal(world.record().status, "failed");
});

// ---- repeated requests -----------------------------------------------------
test("repeating a request with the same key replays the stored outcome without a second transfer or debit", async () => {
  const world = makeWorld();
  await world.send();
  const repeat = await world.send();
  assert.equal(repeat.body.status, "success");
  assert.equal(world.calls.transfer, 1);
  assert.equal(world.ledger.size, 1);
  assert.equal(world.balance, 40000);
});

test("reusing a key for a different request is rejected", async () => {
  const world = makeWorld();
  await world.send();
  const conflict = await world.send({ requestHash: "hash-b", amountMinor: "20000" });
  assert.equal(conflict.status, 409);
  assert.equal(conflict.body.error, "idempotency_key_reused_with_different_request");
  assert.equal(world.balance, 40000);
});

test("a concurrent duplicate start is rejected by the idempotency store", async () => {
  const world = makeWorld();
  const [a, b] = await Promise.all([world.send(), world.send({ newReference: "PBX-FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF" })]);
  const statuses = [a.status, b.status].sort();
  assert.ok(statuses.includes(200) || statuses.includes(202));
  assert.equal(world.calls.transfer <= 1, true);
  assert.equal(world.balance, 40000);
});

// ---- interrupted requests --------------------------------------------------
test("an uncertain provider response holds the debit, and recovery settles it as success", async () => {
  const world = makeWorld();
  world.behaviour.transfer = () => { throw new Error("socket closed"); };
  const first = await world.send();
  assert.equal(first.status, 202);
  assert.equal(first.body.status, "unknown");
  assert.equal(first.body.walletDebit, "posted");
  assert.equal(world.balance, 40000);

  world.behaviour.verify = () => ({ ok: true, data: { reference: REF, amount: 10000, currency: "NGN", status: "success", transfer_code: "TRF_2" } });
  const recovered = await world.verify();
  assert.equal(recovered.body.status, "success");
  assert.equal(recovered.body.walletDebit, "posted");
  assert.equal(recovered.body.providerTransferCode, "TRF_2");
  assert.equal(world.balance, 40000);
  assert.equal(world.ledger.size, 1);
});

test("an uncertain provider response that later fails is reversed exactly once", async () => {
  const world = makeWorld();
  world.behaviour.transfer = () => ({ ok: false, ambiguous: true });
  const first = await world.send();
  assert.equal(first.body.status, "unknown");
  world.behaviour.verify = () => ({ ok: true, data: { reference: REF, amount: 10000, currency: "NGN", status: "reversed" } });
  const one = await world.verify();
  const two = await world.verify();
  assert.equal(one.body.status, "failed");
  assert.equal(one.body.walletDebit, "reversed");
  assert.equal(two.body.settled, true);
  assert.equal(world.balance, 50000);
  assert.equal(world.ledger.size, 2);
});

test("a pending transfer keeps the debit held and settles when the provider confirms", async () => {
  const world = makeWorld();
  world.behaviour.transfer = entry => ({ ok: true, data: { reference: entry.reference, amount: 10000, currency: "NGN", status: "otp" } });
  const first = await world.send();
  assert.equal(first.status, 202);
  assert.equal(first.body.status, "pending");
  assert.equal(first.body.walletDebit, "posted");
  assert.equal(world.balance, 40000);
  world.behaviour.verify = () => ({ ok: true, data: { reference: REF, amount: 10000, currency: "NGN", status: "success" } });
  const done = await world.verify();
  assert.equal(done.body.status, "success");
  assert.equal(world.balance, 40000);
  assert.equal(world.ledger.size, 1);
});

test("a still-pending transfer stays held across repeated status checks", async () => {
  const world = makeWorld();
  world.behaviour.transfer = entry => ({ ok: true, data: { reference: entry.reference, amount: 10000, currency: "NGN", status: "pending" } });
  await world.send();
  world.behaviour.verify = () => ({ ok: true, data: { reference: REF, amount: 10000, currency: "NGN", status: "pending" } });
  for (let i = 0; i < 3; i++) {
    const check = await world.verify();
    assert.equal(check.body.status, "pending");
  }
  assert.equal(world.balance, 40000);
  assert.equal(world.ledger.size, 1);
});

test("a request interrupted after the debit is reversed once the provider is confirmed to have never seen it", async () => {
  const world = makeWorld();
  world.behaviour.transfer = () => { throw new Error("worker killed"); };
  await world.send();
  // Simulate the worker dying before the provider outcome was stored: rewind to "processing".
  const id = SCOPE + "|" + KEY;
  const stored = world.records.get(id);
  world.records.set(id, { ...stored, response_body: { ...stored.response_body, status: "processing" } });

  world.behaviour.verify = () => ({ ok: false, notFound: true });
  const early = await world.verify();
  assert.equal(early.body.status, "processing", "must not reverse while the original request could still be running");
  assert.equal(world.balance, 40000);

  world.clock += TRANSFER_STALE_MS + 1000;
  const late = await world.verify();
  assert.equal(late.body.status, "failed");
  assert.equal(late.body.walletDebit, "reversed");
  assert.equal(late.body.error, "provider_never_received_transfer");
  assert.equal(world.balance, 50000);
});

test("provider verification being unavailable leaves everything untouched", async () => {
  const world = makeWorld();
  world.behaviour.transfer = () => { throw new Error("socket closed"); };
  await world.send();
  world.behaviour.verify = () => { throw new Error("offline"); };
  const check = await world.verify();
  assert.equal(check.status, 502);
  assert.equal(world.balance, 40000);
  assert.equal(world.ledger.size, 1);
});

// ---- wallet faults ---------------------------------------------------------
test("a lost wallet response after the debit posted is recovered without a double debit", async () => {
  const world = makeWorld();
  world.behaviour.walletFault = "throw-after-apply";
  const first = await world.send();
  assert.equal(first.status, 502);
  assert.equal(first.body.walletDebit, "reversal_pending");
  assert.equal(world.calls.transfer, 0, "no provider call without a confirmed debit");
  assert.equal(world.balance, 40000, "the debit really posted even though the response was lost");

  const recovered = await world.verify();
  assert.equal(recovered.body.status, "failed");
  assert.equal(recovered.body.walletDebit, "reversed");
  assert.equal(world.balance, 50000);
  assert.equal(world.ledger.size, 2);
});

test("a wallet fault before the debit posted nets to zero on recovery", async () => {
  const world = makeWorld();
  world.behaviour.walletFault = "throw-before-apply";
  const first = await world.send();
  assert.equal(first.body.walletDebit, "reversal_pending");
  assert.equal(world.balance, 50000);
  const recovered = await world.verify();
  assert.equal(recovered.body.status, "failed");
  assert.equal(world.balance, 50000);
  assert.equal(isTransferSettled(recovered.body), true);
});

test("recovery of an unconfirmed debit never credits money that was not debited", async () => {
  const world = makeWorld({ balance: 0 });
  world.behaviour.walletFault = "throw-before-apply";
  await world.send();
  const recovered = await world.verify();
  assert.equal(recovered.body.walletDebit, "not_debited");
  assert.equal(world.balance, 0);
  assert.equal(world.ledger.size, 0);
});

// ---- mismatches ------------------------------------------------------------
test("an amount mismatch holds the debit and flags review instead of reversing", async () => {
  const world = makeWorld();
  world.behaviour.transfer = entry => ({ ok: true, data: { reference: entry.reference, amount: 99999, currency: "NGN", status: "success" } });
  const result = await world.send();
  assert.equal(result.body.status, "review");
  assert.equal(result.body.error, "provider_response_mismatch");
  assert.equal(result.body.walletDebit, "posted");
  assert.equal(world.balance, 40000);
  assert.equal(world.ledger.size, 1);
});

test("a currency or reference mismatch is also treated as review", async () => {
  for (const data of [
    { reference: REF, amount: 10000, currency: "USD", status: "success" },
    { reference: "PBX-OTHER", amount: 10000, currency: "NGN", status: "success" }
  ]) {
    const world = makeWorld();
    world.behaviour.transfer = () => ({ ok: true, data });
    const result = await world.send();
    assert.equal(result.body.status, "review");
    assert.equal(world.balance, 40000);
  }
});

// ---- consistency -----------------------------------------------------------
test("a transfer is never reported successful without a confirmed wallet debit", async () => {
  const world = makeWorld();
  const result = await world.send();
  assert.equal(result.body.status, "success");
  assert.ok([...world.ledger.values()].some(entry => entry.operation === "sandbox_send"));
});

test("verify on an unknown key returns not found", async () => {
  const world = makeWorld();
  const result = await world.verify();
  assert.equal(result.status, 404);
});

test("a result that could not be persisted is flagged but the ledger stays consistent", async () => {
  const world = makeWorld();
  world.failUpdates = true;
  const result = await world.send();
  assert.equal(result.body.persisted, false);
  assert.equal(world.balance, 40000);
  // Recovery from the stored "processing" record settles from the provider's truth.
  world.failUpdates = false;
  world.behaviour.verify = () => ({ ok: true, data: { reference: REF, amount: 10000, currency: "NGN", status: "success" } });
  const recovered = await world.verify();
  assert.equal(recovered.body.status, "success");
  assert.equal(world.balance, 40000);
  assert.equal(world.ledger.size, 1);
});
