import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const shell = readFileSync(new URL("../src/Shell.jsx", import.meta.url), "utf8");

test("reconciliation amounts are converted from minor units before display", () => {
  assert.match(app, /minorMoney\(item\.local_amount_minor/);
  assert.match(app, /minorMoney\(item\.provider_amount_minor/);
  assert.doesNotMatch(app, /\$\{item\.local_amount_minor\}/);
});

test("Business ledger lists only verified Paystack payments", () => {
  assert.match(app, /ledgerEntries\.filter\(item => item\.operation === "paystack"\)/);
  assert.doesNotMatch(app, /ledgerEntries\.map\(/);
});

test("Operations reloads when opened", () => {
  assert.match(shell, /active=\{tab === "all"\}/);
  assert.match(app, /\[demoMode, active, session\?\.access_token, hasPending\]/);
});

test("choosing a section closes the mobile drawer", () => {
  assert.match(app, /function openSection\(id\) \{\s*setMobileNav\(false\);/);
});
