export const MARKET_PROFILES = Object.freeze({
  NG: Object.freeze({ countryCode:"NG", countryName:"Nigeria", currencyCode:"NGN", currencySymbol:"₦", verificationMethod:"BVN-based verification", verificationSteps:Object.freeze(["BVN identity lookup through an authorised provider","Face match and liveness check","Name and date-of-birth consistency review"]), complianceNote:"Live onboarding must follow applicable CBN requirements and authorised partner KYC tier rules." }),
  GH: Object.freeze({ countryCode:"GH", countryName:"Ghana", currencyCode:"GHS", currencySymbol:"GH₵", verificationMethod:"Ghana Card verification", verificationSteps:Object.freeze(["Ghana Card identity verification","Biometric or liveness check where required","Identity record consistency review"]), complianceNote:"Live onboarding must use an approved identity-verification route and comply with local financial-sector requirements." }),
  US: Object.freeze({ countryCode:"US", countryName:"United States", currencyCode:"USD", currencySymbol:"$", verificationMethod:"US identity verification", verificationSteps:Object.freeze(["SSN or permitted alternative identity information","Government ID or trusted data-source checks where required","Identity and address consistency review"]), complianceNote:"SSN is not the only possible US verification method. Requirements depend on the regulated partner and product." })
});
export function getMarketProfile(countryCode) { return MARKET_PROFILES[String(countryCode || "").trim().toUpperCase()] || MARKET_PROFILES.NG; }
/** Display preference only: this never mutates a wallet balance or converts funds. */
export function getDisplayCurrency({ detectedCountryCode, homeCountryCode, preferredCurrency = "AUTO" } = {}) {
  const preference = String(preferredCurrency || "AUTO").trim().toUpperCase();
  if (preference !== "AUTO") return preference;
  const detected = MARKET_PROFILES[String(detectedCountryCode || "").trim().toUpperCase()];
  const home = MARKET_PROFILES[String(homeCountryCode || "").trim().toUpperCase()];
  return (detected || home || MARKET_PROFILES.NG).currencyCode;
}
/** Demo-only client generator. Production PGAN issuance must be server-side with UNIQUE constraint and collision retry. */
export function generateDemoGlobalAccountNumber(cryptoApi = globalThis.crypto) {
  if (!cryptoApi?.getRandomValues) throw new Error("Secure random number generation is unavailable.");
  const digits = [];
  while (digits.length < 10) {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(20));
    for (const byte of bytes) {
      if (byte >= 250) continue;
      const digit = byte % 10;
      if (digits.length === 0 && digit === 0) continue;
      digits.push(String(digit));
      if (digits.length === 10) break;
    }
  }
  return digits.join("");
}
export function formatDisplayAmount(amount, currencyCode, locale = "en") {
  return new Intl.NumberFormat(locale, { style:"currency", currency:String(currencyCode || "USD").toUpperCase(), maximumFractionDigits:2 }).format(Number(amount) || 0);
}
