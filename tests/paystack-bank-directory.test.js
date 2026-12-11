import test from "node:test";
import assert from "node:assert/strict";
import { normalizePaystackBankDirectory } from "../supabase/functions/_shared/paystack-banks.js";

test("keeps active Nigerian NUBAN institutions only", () => {
  const banks = normalizePaystackBankDirectory([
    { name: "Zenith Bank", code: "057", type: "nuban", active: true },
    { name: "Access Bank", code: "044", type: "nuban", active: true },
    { name: "Inactive", code: "900", type: "nuban", active: false },
    { name: "Deleted", code: "901", type: "nuban", active: true, is_deleted: true },
    { name: "Mobile Money", code: "902", type: "mobile_money", active: true }
  ]);
  assert.deepEqual(banks.map(bank => bank.name), ["Access Bank", "Zenith Bank"]);
  assert.equal(banks[0].country, "Nigeria");
  assert.equal(banks[0].currency, "NGN");
});

test("deduplicates institution codes", () => {
  const banks = normalizePaystackBankDirectory([
    { name: "First Name", code: "044", type: "nuban", active: true },
    { name: "Duplicate", code: "044", type: "nuban", active: true }
  ]);
  assert.equal(banks.length, 1);
  assert.equal(banks[0].name, "First Name");
});

test("handles malformed provider data", () => {
  assert.deepEqual(normalizePaystackBankDirectory(null), []);
  assert.deepEqual(normalizePaystackBankDirectory([{ active: true, type: "nuban" }]), []);
});
