import test from "node:test";
import assert from "node:assert/strict";
import { normalizePaystackBankDirectory } from "../supabase/functions/_shared/paystack-banks.js";

test("keeps active Nigerian NUBAN institutions only for the legacy default", () => {
  const banks = normalizePaystackBankDirectory([
    { name: "Zenith Bank", code: "057", type: "nuban", active: true },
    { name: "Access Bank", code: "044", type: "nuban", active: true },
    { name: "Inactive", code: "900", type: "nuban", active: false },
    { name: "Deleted", code: "901", type: "nuban", active: true, is_deleted: true }
  ]);
  assert.deepEqual(banks.map(bank => bank.name), ["Access Bank", "Zenith Bank"]);
  assert.equal(banks[0].country, "Nigeria");
  assert.equal(banks[0].currency, "NGN");
});

test("normalizes Paystack directories for Ghana, South Africa and Kenya", () => {
  const cases = [
    ["GH", "Ghana", "GHS", "ghipps"],
    ["ZA", "South Africa", "ZAR", "basa"],
    ["KE", "Kenya", "KES", "kepss"]
  ];
  for (const [code, country, currency, type] of cases) {
    const [bank] = normalizePaystackBankDirectory([
      { name: country + " Bank", code: code + "-01", type, active: true, country }
    ], code);
    assert.equal(bank.country, country);
    assert.equal(bank.currency, currency);
    assert.equal(bank.type, type);
  }
});

test("excludes Bank of Ghana from the Ghana payout directory", () => {
  const banks = normalizePaystackBankDirectory([
    { name: "Bank of Ghana", code: "BOG", type: "ghipps", active: true, country: "Ghana" },
    { name: "ABSA Bank Ghana", code: "ABSA", type: "ghipps", active: true, country: "Ghana" },
    { name: "Ecobank Ghana", code: "ECO", type: "ghipps", active: true, country: "Ghana" },
    { name: "OmniBSIC Bank", code: "OMNI", type: "ghipps", active: true, country: "Ghana" },
    { name: "Société Générale", code: "SG", type: "ghipps", active: true, country: "Ghana" },
    { name: "GCB Bank", code: "GCB", type: "ghipps", active: true, country: "Ghana" }
  ], "GH");
  assert.deepEqual(banks.map(bank => bank.name), ["GCB Bank"]);
});

test("deduplicates institution codes and rejects cross-market records", () => {
  const banks = normalizePaystackBankDirectory([
    { name: "First Name", code: "044", type: "nuban", active: true, country: "Nigeria" },
    { name: "Duplicate", code: "044", type: "nuban", active: true, country: "Nigeria" },
    { name: "Wrong Country", code: "045", type: "nuban", active: true, country: "Ghana" }
  ], "NG");
  assert.equal(banks.length, 1);
  assert.equal(banks[0].name, "First Name");
});

test("handles malformed provider data and unsupported markets", () => {
  assert.deepEqual(normalizePaystackBankDirectory(null), []);
  assert.deepEqual(normalizePaystackBankDirectory([{ active: true, type: "nuban" }]), []);
  assert.deepEqual(normalizePaystackBankDirectory([{ name: "Test", code: "1", type: "nuban", active: true }], "US"), []);
});
