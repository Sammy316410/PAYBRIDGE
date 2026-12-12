import test from "node:test";
import assert from "node:assert/strict";
import { currencyFractionDigits, fromMinorUnits, formatCurrency } from "../src/lib/currency.js";

test("currency minor units use the ISO currency exponent", () => {
  assert.equal(currencyFractionDigits("NGN"), 2);
  assert.equal(currencyFractionDigits("USD"), 2);
  assert.equal(currencyFractionDigits("JPY"), 0);
  assert.equal(currencyFractionDigits("KWD"), 3);
});

test("minor units convert correctly for zero-, two-, and three-decimal currencies", () => {
  assert.equal(fromMinorUnits("12500", "NGN"), 125);
  assert.equal(fromMinorUnits("125", "JPY"), 125);
  assert.equal(fromMinorUnits("125000", "KWD"), 125);
});

test("currency formatting retains the currency's fraction precision", () => {
  assert.match(formatCurrency(125, "JPY"), /125/);
  assert.match(formatCurrency(125, "KWD"), /125\.000/);
});
