import { parseFiatAmountToMinor } from "./paystack.js";

export const PAYSTACK_NG_SANDBOX_FIXTURE = Object.freeze({
  countryCode: "NG",
  currencyCode: "NGN",
  bankCode: "057",
  bankName: "Zenith Bank",
  accountNumber: "1000000001"
});

export function validatePaystackSandboxFixture(input = {}) {
  const fixture = PAYSTACK_NG_SANDBOX_FIXTURE;
  if (String(input.countryCode || "").toUpperCase() !== fixture.countryCode ||
      String(input.currencyCode || "").toUpperCase() !== fixture.currencyCode ||
      String(input.bankCode || "") !== fixture.bankCode ||
      String(input.accountNumber || "") !== fixture.accountNumber) {
    throw new Error("Only Paystack's documented Nigerian sandbox test recipient is enabled.");
  }
  return fixture;
}

export function parseSandboxTransferAmount(value) {
  const minor = BigInt(parseFiatAmountToMinor(value, "NGN"));
  // Keep the demonstration bounded to ₦100–₦1,000. Test mode never moves real funds.
  if (minor < 10000n || minor > 100000n) {
    throw new Error("Sandbox transfer amount must be between NGN 100 and NGN 1,000.");
  }
  return minor.toString();
}

export function buildPaystackSandboxRecipientPayload(accountName) {
  const name = String(accountName || "").trim().slice(0, 120);
  if (!name) throw new Error("Paystack did not return a verified account name.");
  return {
    type: "nuban",
    name,
    account_number: PAYSTACK_NG_SANDBOX_FIXTURE.accountNumber,
    bank_code: PAYSTACK_NG_SANDBOX_FIXTURE.bankCode,
    currency: PAYSTACK_NG_SANDBOX_FIXTURE.currencyCode,
    description: "PAYBRIDGE sandbox test recipient"
  };
}

export function buildPaystackSandboxTransferPayload({ amountMinor, recipientCode, reference }) {
  const amount = String(amountMinor || "");
  const recipient = String(recipientCode || "").trim();
  const ref = String(reference || "").trim();
  if (!/^[1-9]\\d*$/.test(amount) || BigInt(amount) < 10000n || BigInt(amount) > 100000n) {
    throw new Error("Sandbox transfer amount is invalid.");
  }
  if (!/^RCP_[A-Za-z0-9]+$/.test(recipient)) throw new Error("Paystack recipient code is invalid.");
  if (!/^PBX-[A-F0-9]{32}$/.test(ref)) throw new Error("Sandbox transfer reference is invalid.");
  return {
    source: "balance",
    amount,
    recipient,
    reference: ref,
    reason: "PAYBRIDGE sandbox transfer test",
    currency: "NGN"
  };
}
