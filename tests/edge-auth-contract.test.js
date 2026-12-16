import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");

const userAuthenticatedFunctions = [
  "create-fiat-checkout",
  "verify-fiat-checkout",
  "list-fiat-intents",
  "merchant-ledger",
  "merchant-reconciliation",
  "merchant-balance",
  "sandbox-wallet-operation",
  "personal-wallet"
];

test("user-facing financial Edge Functions require a verified Supabase user context", () => {
  const config = read("supabase/config.toml");
  for (const name of userAuthenticatedFunctions) {
    const source = read("supabase/functions/" + name + "/index.ts");
    assert.match(source, /withSupabase\(\{\s*auth:\s*["']user["']\s*\}/, name + " must use withSupabase auth:user");
    assert.match(source, /ctx\.(?:userClaims\?\.id|jwtClaims\?\.sub)/, name + " must derive identity from verified claims");
    const expectedVerifyJwt = ["merchant-balance", "sandbox-wallet-operation", "personal-wallet"].includes(name) ? "true" : "false";
    assert.match(config, new RegExp("\\[functions\\." + name + "\\][\\s\\S]*?verify_jwt\\s*=\\s*" + expectedVerifyJwt), name + " must use the expected gateway JWT setting");
  }
});

test("Business payment and ledger endpoints reject non-Business accounts", () => {
  const shared = read("supabase/functions/_shared/merchant-auth.ts");
  assert.match(shared, /from\(["']merchant_profiles["']\)/);
  assert.match(shared, /eq\(["']user_id["'],\s*userId\)/);
  assert.match(shared, /data\.account_type\s*!==\s*["']business["']/);
  assert.match(shared, /status:\s*403/);

  for (const name of [
    "create-fiat-checkout",
    "verify-fiat-checkout",
    "list-fiat-intents",
    "merchant-reconciliation"
  ]) {
    const source = read("supabase/functions/" + name + "/index.ts");
    assert.match(source, /requireBusinessAccount\(ctx,\s*merchantId\)/, name + " must enforce Business account access");
  }
  for (const name of ["merchant-ledger", "merchant-balance", "sandbox-wallet-operation"]) {
    const source = read("supabase/functions/" + name + "/index.ts");
    assert.match(source, /account_type\s*!==\s*["']business["']/, name + " must reject non-Business accounts");
  }
});

test("merchant payment queries are scoped to the authenticated merchant", () => {
  const checkout = read("supabase/functions/create-fiat-checkout/index.ts");
  const list = read("supabase/functions/list-fiat-intents/index.ts");
  const verify = read("supabase/functions/verify-fiat-checkout/index.ts");
  const reconcile = read("supabase/functions/merchant-reconciliation/index.ts");

  assert.match(checkout, /\.eq\(["']merchant_id["'],\s*merchantId\)/);
  assert.match(list, /\.eq\(["']merchant_id["'],\s*merchantId\)/);
  assert.match(verify, /\.eq\(["']merchant_id["'],\s*merchantId\)/);
  assert.match(reconcile, /\.eq\(["']merchant_id["'],\s*merchantId\)/);
});

test("personal-wallet identity is derived from the JWT and never caller-supplied", () => {
  const source = read("supabase/functions/personal-wallet/index.ts");
  assert.match(source, /ctx\.userClaims\?\.id\s*\?\?\s*ctx\.jwtClaims\?\.sub/);
  assert.doesNotMatch(source, /input\.(?:userId|user_id|accountId|account_id)/);
  assert.match(source, /p_sender_user_id:\s*userId/);
  assert.match(source, /p_user_id:\s*userId/);
});

test("public payment lookup returns a narrow public response, not raw intent metadata", () => {
  const source = read("supabase/functions/get-public-payment/index.ts");
  assert.match(source, /select",\s*"reference,amount_decimal,currency_code,status,metadata,merchant_id"/);
  assert.match(source, /businessName:\s*profiles\?\.\[0\]\?\.business_name/);
  assert.match(source, /\["pending",\s*"processing",\s*"unknown"\]\.includes/);
  assert.match(source, /checkoutUrl:\s*\["pending",\s*"processing",\s*"unknown"\]\.includes/);
  assert.doesNotMatch(source, /return reply\(\{[\s\S]*?metadata:/);
});
