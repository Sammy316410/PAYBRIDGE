import { withSupabase } from "npm:@supabase/server";

function corsHeadersFor(req: Request) {
  const configuredOrigins = Deno.env.get("PAYBRIDGE_ALLOWED_ORIGINS") || "";
  const allowedOrigins = new Set([
    "https://paybridge.samuelobinna31.workers.dev",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    ...configuredOrigins.split(",").map(origin => origin.trim()).filter(Boolean)
  ]);
  const origin = req.headers.get("origin") || "";
  return {
    ...(allowedOrigins.has(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Content-Type": "application/json",
    "Vary": "Origin"
  };
}

const handler = withSupabase({ auth: "user" }, async (_req, ctx) => {
  const corsHeaders = corsHeadersFor(_req);
  function reply(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Cache-Control": "no-store" }
    });
  }

  const merchantId = ctx.userClaims?.id ?? ctx.jwtClaims?.sub;
  if (!merchantId) return reply({ error: "unauthorized" }, 401);

  const { data: profile, error: profileError } = await ctx.supabaseAdmin
    .from("merchant_profiles")
    .select("account_type")
    .eq("user_id", merchantId)
    .maybeSingle();
  if (profileError) return reply({ error: "account_lookup_failed" }, 500);
  if (!profile || profile.account_type !== "business") {
    return reply({ error: "business_account_required" }, 403);
  }

  const ledgerCode = "merchant:" + merchantId;
  const { data: accounts, error: accountError } = await ctx.supabaseAdmin
    .from("pb_ledger_accounts")
    .select("id,currency_code")
    .eq("ledger_code", ledgerCode)
    .eq("account_code", "merchant_payable");
  if (accountError) return reply({ error: "merchant_balance_accounts_load_failed" }, 500);
  if (!accounts?.length) return reply({ balances: [] });

  const accountCurrency = new Map<string, string>();
  for (const account of accounts) {
    accountCurrency.set(account.id, String(account.currency_code || "NGN").trim().toUpperCase());
  }
  const totals = new Map<string, { available: bigint; received: bigint; paymentIds: Set<string> }>();
  for (const currency of accountCurrency.values()) {
    if (!totals.has(currency)) totals.set(currency, { available: 0n, received: 0n, paymentIds: new Set() });
  }

  let offset = 0;
  const pageSize = 1000;
  while (true) {
    const { data: transactions, error: transactionError } = await ctx.supabaseAdmin
      .from("pb_ledger_transactions")
      .select("id,metadata")
      .eq("ledger_code", ledgerCode)
      .eq("status", "posted")
      .order("created_at", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (transactionError) return reply({ error: "merchant_balance_transactions_load_failed" }, 500);

    const transactionIds = (transactions || []).map((item: any) => item.id).filter(Boolean);
    if (!transactionIds.length) break;
    const metadataByTransaction = new Map<string, any>(
      (transactions || []).map((item: any) => [item.id, item.metadata || {}])
    );

    for (let start = 0; start < transactionIds.length; start += 200) {
      const batch = transactionIds.slice(start, start + 200);
      const { data: entries, error: entryError } = await ctx.supabaseAdmin
        .from("pb_ledger_entries")
        .select("transaction_id,account_id,direction,amount_minor")
        .in("transaction_id", batch)
        .in("account_id", [...accountCurrency.keys()]);
      if (entryError) return reply({ error: "merchant_balance_entries_load_failed" }, 500);

      for (const entry of entries || []) {
        const currency = accountCurrency.get(entry.account_id);
        if (!currency) continue;
        const bucket = totals.get(currency);
        if (!bucket) continue;
        const amount = BigInt(String(entry.amount_minor || "0"));
        if (entry.direction === "credit") {
          bucket.available += amount;
          const operation = String(metadataByTransaction.get(entry.transaction_id)?.operation || "");
          if (operation !== "sandbox_topup") {
            bucket.received += amount;
            bucket.paymentIds.add(entry.transaction_id);
          }
        } else if (entry.direction === "debit") {
          bucket.available -= amount;
        }
      }
    }

    if (transactionIds.length < pageSize) break;
    offset += pageSize;
  }

  const balances = [...totals.entries()]
    .map(([currencyCode, value]) => ({
      currencyCode,
      availableMinor: value.available.toString(),
      totalReceivedMinor: value.received.toString(),
      postedPaymentCount: value.paymentIds.size
    }))
    .sort((a, b) => a.currencyCode.localeCompare(b.currencyCode));

  return reply({ balances });
});

export default {
  fetch(req: Request) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(req) });
    return handler(req);
  }
};
