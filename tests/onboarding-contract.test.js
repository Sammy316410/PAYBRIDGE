import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const gate = read("src/AuthGate.jsx");

test("Business is the default sign-up and Personal stays available", () => {
  assert.match(gate, /\[signupType,setSignupType\]=useState\("business"\)/);
  assert.match(gate, /Create a Personal account/);
  assert.match(gate, /className=\{"auth-shell auth-"\+accountTheme\}/);
  assert.match(gate, /Your money, your personal space\./);
  assert.match(gate, /Explore your personal account, balances and activity\./);
  assert.match(gate, /<PersonalHome /);
});

test("sign-in routes by the stored account type", () => {
  assert.match(gate, /const actual=p\?\.account_type\|\|/);
  assert.doesNotMatch(gate, /Please use the /);
});

test("the sample mismatch is labelled as simulated", () => {
  assert.match(read("src/SellerHome.jsx"), /demoMode \? "Simulated example · "/);
});
