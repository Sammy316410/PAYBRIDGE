import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");

// These are static contract tests: they check the source, because database and Deno tests cannot run in CI here.

test("every deployed Edge Function is declared in supabase/config.toml", () => {
  const config = read("supabase/config.toml");
  const names = readdirSync(new URL("../supabase/functions/", import.meta.url), { withFileTypes: true })
    .filter(entry => entry.isDirectory() && !entry.name.startsWith("_"))
    .map(entry => entry.name);
  for (const name of names) assert.ok(config.includes(`[functions.${name}]`), `config.toml is missing ${name}`);
});

test("personal-wallet derives the user from the verified JWT, never from the request body", () => {
  const source = read("supabase/functions/personal-wallet/index.ts");
  assert.match(source, /ctx\.userClaims\?\.id \?\? ctx\.jwtClaims\?\.sub/);
  assert.doesNotMatch(source, /input\.(userId|user_id|accountId)/);
  assert.match(source, /personal_account_required|account_type/);
});

test("personal-wallet throttles writes and caps self-credit", () => {
  const source = read("supabase/functions/personal-wallet/index.ts");
  assert.match(source, /consumeUserRateLimit\(ctx\.supabaseAdmin,userId,"personal-wallet"/);
  assert.match(source, /MAX_SELF_CREDIT_MINOR/);
  assert.match(source, /personal_wallet_credit_limit_exceeded/);
});

test("transfer function only runs against sandbox Paystack keys and is rate limited", () => {
  const source = read("supabase/functions/paystack-sandbox-transfer/index.ts");
  assert.match(source, /sk_test_/);
  assert.match(source, /consumeUserRateLimit/);
  assert.match(source, /requireBusinessAccount/);
});

test("browser code never ships a Paystack secret key", () => {
  for (const file of ["src/App.jsx", "src/PersonalHome.jsx", "src/WalletFlows.jsx", "src/lib/payments-api.js"]) {
    assert.doesNotMatch(read(file), /sk_(test|live)_[A-Za-z0-9]{8,}/, file);
  }
});

test("Business workspace no longer exposes sandbox wallet transfers; Personal keeps its guarded transfer flow", () => {
  const business = read("src/App.jsx");
  assert.doesNotMatch(business, /completeTransfer\(|WalletFlows|postSandboxWalletOperation/);
  assert.doesNotMatch(business, /Gift card simulation|Transfer simulation|Digital asset|USDC|USDT|Polygon|Arbitrum/);
  const personal = read("src/PersonalHome.jsx");
  assert.match(personal, /completeTransfer\(/);
  assert.doesNotMatch(personal, /walletDebitStatus:"posted"/);
});

test("personal activity is loaded from the saved ledger, not local state", () => {
  const source = read("src/PersonalHome.jsx");
  assert.match(source, /getPersonalWallet\(accessToken\)/);
  assert.doesNotMatch(source, /setActivity\(/);
});

test("dead personal tiles and fake security toggles are gone", () => {
  const home = read("src/PersonalHome.jsx");
  for (const id of ["airtime", "data", "tv", "electricity", "giftcards"]) assert.doesNotMatch(home, new RegExp(`id:"${id}"`));
  assert.doesNotMatch(home, /Notifications/);
  const security = read("src/SecurityCenter.jsx");
  assert.doesNotMatch(security, /Demo passed/);
  assert.doesNotMatch(security, /setFraudMonitoring|setDeviceAlerts/);
});

test("wallet panel reuses its idempotency key for identical retries", () => {
  const source = read("src/PersonalWalletPanel.jsx");
  assert.match(source, /attemptRef/);
  assert.equal(existsSync(new URL("../src/PersonalWalletPanel.jsx", import.meta.url)), true);
});
