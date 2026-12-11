import test from "node:test";
import assert from "node:assert/strict";
import { verifyPaystackWebhookSignature } from "../supabase/functions/_shared/paystack.js";

const encoder = new TextEncoder();
const rawBody = encoder.encode(
  '{"event":"charge.success","data":{"id":987654321,"reference":"PB-SANDBOX-REPLAY-001","amount":12500,"currency":"NGN"}}'
);

async function hmacSha512Hex(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"]
  );
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, message));
  return [...signature].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

test("accepts a valid Paystack HMAC-SHA512 signature over the exact raw body", async () => {
  const secretKey = "sk_test_paybridge_fixture_only";
  const signature = await hmacSha512Hex(secretKey, rawBody);

  const accepted = await verifyPaystackWebhookSignature({
    rawBody,
    paystackSignature: "",
    legacySignature: signature,
    signingSecret: "",
    secretKey,
  });

  assert.equal(accepted, true);
});

test("rejects a valid signature when even one raw-body byte changes", async () => {
  const secretKey = "sk_test_paybridge_fixture_only";
  const signature = await hmacSha512Hex(secretKey, rawBody);
  const tamperedBody = rawBody.slice();
  tamperedBody[tamperedBody.length - 2] ^= 1;

  const accepted = await verifyPaystackWebhookSignature({
    rawBody: tamperedBody,
    paystackSignature: "",
    legacySignature: signature,
    signingSecret: "",
    secretKey,
  });

  assert.equal(accepted, false);
});

test("rejects a signature generated with a different secret", async () => {
  const signature = await hmacSha512Hex("sk_test_wrong_fixture_secret", rawBody);

  const accepted = await verifyPaystackWebhookSignature({
    rawBody,
    paystackSignature: "",
    legacySignature: signature,
    signingSecret: "",
    secretKey: "sk_test_paybridge_fixture_only",
  });

  assert.equal(accepted, false);
});

test("rejects missing, malformed and non-hex signatures", async () => {
  for (const legacySignature of ["", "not-a-signature", "g".repeat(128), "a".repeat(127)]) {
    const accepted = await verifyPaystackWebhookSignature({
      rawBody,
      paystackSignature: "",
      legacySignature,
      signingSecret: "",
      secretKey: "sk_test_paybridge_fixture_only",
    });
    assert.equal(accepted, false, String(legacySignature).slice(0, 20));
  }
});

test("accepts a fresh timestamped signature and rejects a stale replay window", async () => {
  const signingSecret = "whsec_paybridge_fixture_only";
  const nowSeconds = 1_800_000_000;
  const timestamp = String(nowSeconds);
  const prefix = encoder.encode(timestamp + ".");
  const signedBody = new Uint8Array(prefix.length + rawBody.length);
  signedBody.set(prefix);
  signedBody.set(rawBody, prefix.length);
  const signature = await hmacSha512Hex(signingSecret, signedBody);
  const paystackSignature = `t=${timestamp},v1=whk_fixture_001:${signature}`;

  const fresh = await verifyPaystackWebhookSignature({
    rawBody,
    paystackSignature,
    legacySignature: "",
    signingSecret,
    secretKey: "",
    nowSeconds,
  });
  const stale = await verifyPaystackWebhookSignature({
    rawBody,
    paystackSignature,
    legacySignature: "",
    signingSecret,
    secretKey: "",
    nowSeconds: nowSeconds + 301,
  });

  assert.equal(fresh, true);
  assert.equal(stale, false);
});
