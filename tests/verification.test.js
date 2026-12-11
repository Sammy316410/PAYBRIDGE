import test from "node:test";
import assert from "node:assert/strict";
import { verifyPaymentEvent } from "../src/verification.js";

const request = {
  id: "PB-TEST-1",
  amount: 125,
  asset: "USDC",
  network: "Base",
  reference: "PB-TEST-1-REF",
  destination: "sandbox:merchant:base",
  status: "pending"
};
const event = {
  amount: 125,
  asset: "USDC",
  network: "Base",
  reference: "PB-TEST-1-REF",
  destination: "sandbox:merchant:base",
  txHash: "0x" + "a".repeat(64)
};

test("matching sandbox payloads remain unverified without independent chain evidence", () => {
  const result = verifyPaymentEvent(request, event);
  assert.equal(result.accepted, false);
  assert.equal(result.payloadMatches, true);
  assert.equal(result.status, "review");
  assert.deepEqual(result.reasons, ["sandbox_payload_not_independently_verified"]);
});

test("flags underpayment and overpayment separately", () => {
  assert.ok(verifyPaymentEvent(request, {...event, amount: 124.99}).reasons.includes("underpayment"));
  assert.ok(verifyPaymentEvent(request, {...event, amount: 125.01}).reasons.includes("overpayment"));
});

test("flags asset, network, reference and destination mismatches", () => {
  const result = verifyPaymentEvent(request, {
    ...event, asset: "USDT", network: "Polygon", reference: "wrong", destination: "wrong"
  });
  for (const reason of ["asset_mismatch", "network_mismatch", "reference_mismatch", "destination_mismatch"]) {
    assert.ok(result.reasons.includes(reason), reason);
  }
});

test("rejects a transaction hash already seen", () => {
  const result = verifyPaymentEvent(request, event, {seenTransactionHashes: [event.txHash]});
  assert.ok(result.reasons.includes("duplicate_transaction"));
});

test("rejects missing transaction hashes and already-paid requests", () => {
  assert.ok(verifyPaymentEvent(request, {...event, txHash: ""}).reasons.includes("missing_transaction_hash"));
  assert.ok(verifyPaymentEvent({...request, status: "paid"}, event).reasons.includes("request_already_paid"));
});

test("normalizes harmless casing and whitespace differences", () => {
  const result = verifyPaymentEvent(request, {
    ...event, asset: " usdc ", network: "BASE", reference: " pb-test-1-ref ",
    destination: " SANDBOX:MERCHANT:BASE "
  });
  assert.equal(result.accepted, false);
  assert.equal(result.payloadMatches, true);
});
