import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describeLedgerActivity } from "../src/lib/transfer-flow.js";

test("a linked reversal is shown as money coming back, never as a second debit", () => {
  const info = describeLedgerActivity({ operation: "sandbox_reversal" });
  assert.equal(info.incoming, true);
  assert.equal(info.label, "Transfer reversal");
});

test("an internal PAYBRIDGE transfer is outgoing and labelled for the sender", () => {
  const info = describeLedgerActivity({ operation: "sandbox_internal_transfer" });
  assert.equal(info.incoming, false);
  assert.equal(info.label, "Sent to PAYBRIDGE account");
  assert.equal(describeLedgerActivity({ operation: "sandbox_receive" }).incoming, true);
});

test("legacy reversal rows and unknown operations keep their behaviour", () => {
  assert.equal(describeLedgerActivity({ operation: "sandbox_topup", counterparty: "Reversal of PBX-1" }).label, "Transfer reversal");
  assert.equal(describeLedgerActivity({ operation: "sandbox_topup" }).label, "Wallet funding");
  assert.equal(describeLedgerActivity({ operation: "something_new" }).label, "Wallet activity");
  assert.equal(describeLedgerActivity({ operation: "something_new" }).incoming, false);
});

test("wallet history exposes the counterparty account number for internal transfers", () => {
  const source = readFileSync(new URL("../supabase/functions/personal-wallet/index.ts", import.meta.url), "utf8");
  assert.match(source, /metadata\?\.recipientAccountNumber/);
  assert.match(source, /metadata\?\.counterpartyAccountNumber/);
});

test("the Personal transfer amount field accepts two decimal places", () => {
  const source = readFileSync(new URL("../src/PersonalHome.jsx", import.meta.url), "utf8");
  assert.match(source, /type="number" inputMode="decimal" step="0\.01" min="0\.01" value=\{form\.amount\}/);
});
