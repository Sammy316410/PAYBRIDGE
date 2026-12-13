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
      .from("merchant_profiles").select("account_type")
      .eq("user_id", merchantId).maybeSingle();
    if (profileError) return reply({ error: "account_lookup_failed" }, 500);
    if (!profile || profile.account_type !== "business") {
      return reply({ error: "business_account_required" }, 403);
    }

    const { data: intents, error: intentError } = await ctx.supabaseAdmin
      .from("pb_payment_intents")
      .select("reference,ledger_transaction_id,created_at")
      .eq("merchant_id", merchantId)
      .not("ledger_transaction_id", "is", null)
      .order("created_at", { ascending: false })
      .limit(50);
    if (intentError) return reply({ error: "merchant_ledger_load_failed" }, 500);

    const transactionIds = [...new Set((intents || [])
      .map((item: any) => item.ledger_transaction_id).filter(Boolean))];
    if (!transactionIds.length) return reply({ transactions: [] });

    const [{ data: transactions, error: transactionError }, { data: entries, error: entriesError }] =
      await Promise.all([
        ctx.supabaseAdmin.from("pb_ledger_transactions")
          .select("id,external_reference,description,currency_code,status,posted_at,created_at")
          .in("id", transactionIds).eq("status", "posted")
          .order("posted_at", { ascending: false }),
        ctx.supabaseAdmin.from("pb_ledger_entries")
          .select("transaction_id,direction,amount_minor,account:pb_ledger_accounts(account_code,account_type,currency_code)")
          .in("transaction_id", transactionIds)
      ]);
    if (transactionError || entriesError) return reply({ error: "ledger_entries_load_failed" }, 500);

    const referenceByTransaction = new Map((intents || [])
      .map((item: any) => [item.ledger_transaction_id, item.reference]));
    const entriesByTransaction = new Map<string, any[]>();
    for (const entry of entries || []) {
      const list = entriesByTransaction.get(entry.transaction_id) || [];
      const account = Array.isArray(entry.account) ? entry.account[0] : entry.account;
      list.push({
        accountCode: account?.account_code || "Ledger account",
        accountType: account?.account_type || "account",
        direction: entry.direction,
        amountMinor: String(entry.amount_minor),
        currencyCode: account?.currency_code || null
      });
      entriesByTransaction.set(entry.transaction_id, list);
    }

    const result = (transactions || []).map((transaction: any) => {
      const lines = entriesByTransaction.get(transaction.id) || [];
      const debit = lines.filter(line => line.direction === "debit")
        .reduce((sum, line) => sum + BigInt(line.amountMinor), 0n);
      const credit = lines.filter(line => line.direction === "credit")
        .reduce((sum, line) => sum + BigInt(line.amountMinor), 0n);
      return {
        id: transaction.id,
        reference: referenceByTransaction.get(transaction.id) || transaction.external_reference || "—",
        description: transaction.description || "Verified sandbox payment",
        currencyCode: String(transaction.currency_code || "NGN").trim(),
        status: transaction.status,
        postedAt: transaction.posted_at || transaction.created_at,
        debitMinor: debit.toString(),
        creditMinor: credit.toString(),
        balanced: debit > 0n && debit === credit,
        entries: lines
      };
    });
    return reply({ transactions: result });
  });

export default {
  fetch(req: Request) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeadersFor(req) });
    return handler(req);
  }
};
