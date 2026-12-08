import test from "node:test";
import assert from "node:assert/strict";
import { MARKET_PROFILES, formatDisplayAmount, generateDemoGlobalAccountNumber, getDisplayCurrency, getMarketProfile } from "../src/lib/global-profile.js";
test("country profiles provide separate local KYC journeys and currencies", () => {
  assert.equal(getMarketProfile("NG").currencyCode,"NGN"); assert.match(getMarketProfile("NG").verificationMethod,/BVN/);
  assert.equal(getMarketProfile("GH").currencyCode,"GHS"); assert.match(getMarketProfile("GH").verificationMethod,/Ghana Card/);
  assert.equal(getMarketProfile("US").currencyCode,"USD"); assert.match(getMarketProfile("US").verificationMethod,/US identity/);
  assert.equal(getMarketProfile("unknown").countryCode,"NG"); assert.equal(Object.keys(MARKET_PROFILES).length,3);
});
test("display currency follows detected country only in AUTO mode", () => {
  assert.equal(getDisplayCurrency({detectedCountryCode:"US",homeCountryCode:"NG"}),"USD");
  assert.equal(getDisplayCurrency({detectedCountryCode:"GH",homeCountryCode:"NG"}),"GHS");
  assert.equal(getDisplayCurrency({detectedCountryCode:"US",homeCountryCode:"NG",preferredCurrency:"NGN"}),"NGN");
  assert.equal(getDisplayCurrency({homeCountryCode:"NG"}),"NGN");
});
test("demo global account number is ten digits and does not begin with zero", () => {
  const values=[new Uint8Array(20).fill(1)]; const fakeCrypto={getRandomValues:()=>values.shift()||new Uint8Array(20).fill(2)};
  assert.match(generateDemoGlobalAccountNumber(fakeCrypto),/^[1-9]\\d{9}$/);
});
test("currency formatter rejects unsupported currency codes", () => {
  assert.match(formatDisplayAmount(1250,"NGN"),/1,250/); assert.throws(()=>formatDisplayAmount(10,"NOT_A_CURRENCY"));
});
