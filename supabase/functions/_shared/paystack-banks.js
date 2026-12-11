const MARKET = {
  NG: { country: "Nigeria", currency: "NGN" },
  GH: { country: "Ghana", currency: "GHS" },
  ZA: { country: "South Africa", currency: "ZAR" },
  KE: { country: "Kenya", currency: "KES" }
};

export function normalizePaystackBankDirectory(records, countryCode = "NG", currencyCode) {
  if (!Array.isArray(records)) return [];
  const market = MARKET[String(countryCode || "NG").toUpperCase()];
  if (!market) return [];
  const currency = currencyCode || market.currency;
  const byCode = new Map();
  for (const record of records) {
    if (!record || record.active !== true || record.is_deleted === true) continue;
    const code = String(record.code || "").trim();
    const name = String(record.name || "").trim();
    const type = String(record.type || "").trim().toLowerCase();
    if (!code || !name || !type || byCode.has(code)) continue;
    if (record.country && String(record.country).toLowerCase() !== market.country.toLowerCase()) continue;
    // Paystack currently advises excluding Bank of Ghana from Ghanaian payout destinations.
    if (countryCode === "GH" && [
      "absa bank ghana", "ecobank (ghana)", "ecobank ghana",
      "bank of ghana", "omni bsic bank", "omnibusic bank",
      "société générale", "societe generale"
    ].includes(name.toLowerCase())) continue;
    byCode.set(code, Object.freeze({
      code, name, slug: String(record.slug || ""), country: market.country,
      currency, type
    }));
  }
  return [...byCode.values()].sort((a, b) => a.name.localeCompare(b.name));
}
