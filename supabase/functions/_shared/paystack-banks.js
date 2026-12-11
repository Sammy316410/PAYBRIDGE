export function normalizePaystackBankDirectory(records) {
  if (!Array.isArray(records)) return [];
  const byCode = new Map();
  for (const record of records) {
    if (!record || record.active !== true || record.is_deleted === true || record.type !== "nuban") continue;
    const code = String(record.code || "").trim();
    const name = String(record.name || "").trim();
    if (!code || !name || byCode.has(code)) continue;
    byCode.set(code, Object.freeze({
      code, name, slug: String(record.slug || ""),
      country: "Nigeria", currency: "NGN", type: "nuban"
    }));
  }
  return [...byCode.values()].sort((a, b) => a.name.localeCompare(b.name));
}
