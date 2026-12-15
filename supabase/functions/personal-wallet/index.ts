import { withSupabase } from "npm:@supabase/server";
import { consumeUserRateLimit } from "../_shared/rate-limit.ts";

// 1,000,000.00 in minor units (NGN kobo / USD cents).
const MAX_SELF_CREDIT_MINOR=100_000_000n;

function corsHeadersFor(req: Request) {
  const configured = Deno.env.get("PAYBRIDGE_ALLOWED_ORIGINS") || "";
  const allowed = new Set(["https://paybridge.samuelobinna31.workers.dev","http://localhost:5173","http://127.0.0.1:5173",
    ...configured.split(",").map(x => x.trim()).filter(Boolean)]);
  const origin = req.headers.get("origin") || "";
  return {
    ...(allowed.has(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Content-Type": "application/json", "Vary": "Origin"
  };
}

const handler = withSupabase({ auth: "user" }, async (req, ctx) => {
  const cors = corsHeadersFor(req);
  const reply = (body: unknown, status=200) => new Response(JSON.stringify(body), {
    status, headers: { ...cors, "Cache-Control": "no-store" }
  });
  const userId = ctx.userClaims?.id ?? ctx.jwtClaims?.sub;
  if (!userId) return reply({error:"unauthorized"},401);
  const {data:profile,error:profileError}=await ctx.supabaseAdmin.from("merchant_profiles")
    .select("account_type").eq("user_id",userId).maybeSingle();
  if(profileError)return reply({error:"account_lookup_failed"},500);
  if(!profile||!["personal","business"].includes(profile.account_type))return reply({error:"wallet_account_required"},403);
  const ledgerCode=profile.account_type==="personal"?"personal:"+userId:"merchant:"+userId;
  const walletAccountCode=profile.account_type==="personal"?"personal_wallet":"merchant_payable";

  if(req.method==="GET"){
    const {data:accounts,error:accountError}=await ctx.supabaseAdmin.from("pb_ledger_accounts")
      .select("id,currency_code").eq("ledger_code",ledgerCode).eq("account_code",walletAccountCode);
    if(accountError)return reply({error:"personal_wallet_accounts_load_failed"},500);
    const accountCurrencies=new Map<string,string>();
    const balances=new Map<string,bigint>();
    for(const account of accounts||[]){
      const currency=String(account.currency_code||"NGN").trim().toUpperCase();
      accountCurrencies.set(account.id,currency); balances.set(currency,0n);
    }
    if(accountCurrencies.size){
      const {data:entries,error:entryError}=await ctx.supabaseAdmin.from("pb_ledger_entries")
        .select("account_id,direction,amount_minor,transaction:pb_ledger_transactions!inner(status)")
        .in("account_id",[...accountCurrencies.keys()]);
      if(entryError)return reply({error:"personal_wallet_entries_load_failed"},500);
      for(const entry of entries||[]){
        const tx=Array.isArray(entry.transaction)?entry.transaction[0]:entry.transaction;
        if(tx?.status!=="posted")continue;
        const currency=accountCurrencies.get(entry.account_id); if(!currency)continue;
        const amount=BigInt(String(entry.amount_minor||"0"));
        balances.set(currency,(balances.get(currency)||0n)+(entry.direction==="credit"?amount:-amount));
      }
    }
    const {data:transactions,error:txError}=await ctx.supabaseAdmin.from("pb_ledger_transactions")
      .select("id,external_reference,description,currency_code,status,posted_at,created_at,metadata")
      .eq("ledger_code",ledgerCode).eq("status","posted").order("posted_at",{ascending:false}).limit(50);
    if(txError)return reply({error:"personal_wallet_history_load_failed"},500);
    return reply({
      balances:[...balances.entries()].map(([currencyCode,amount])=>({currencyCode,availableMinor:amount.toString()})),
      transactions:(transactions||[]).map((tx:any)=>({
        id:tx.id,reference:tx.external_reference,description:tx.description,
        currencyCode:String(tx.currency_code||"NGN").trim(),amountMinor:String(tx.metadata?.amountMinor||"0"),
        operation:tx.metadata?.operation||"wallet_activity",counterparty:tx.metadata?.counterparty||tx.metadata?.recipientAccountNumber||tx.metadata?.counterpartyAccountNumber||null,
        note:tx.metadata?.note||null,postedAt:tx.posted_at||tx.created_at
      }))
    });
  }
  if(req.method!=="POST")return reply({error:"method_not_allowed"},405);
  let input:Record<string,unknown>;
  try{input=await req.json();}catch{return reply({error:"invalid_json_body"},400);}
  const operation=String(input.operation||""), amountMinor=String(input.amountMinor||"");
  const currencyCode=String(input.currencyCode||"").trim().toUpperCase();
  const idempotencyKey=String(input.idempotencyKey||""), reference=String(input.reference||"");
  const counterparty=String(input.counterparty||"").trim(), note=String(input.note||"").trim();
  const recipientAccountNumber=String(input.recipientAccountNumber||"").trim();
  if(profile.account_type!=="personal"&&operation!=="internal_transfer")return reply({error:"business_wallet_operation_not_allowed"},403);
  if(!["sandbox_topup","sandbox_receive","sandbox_send","sandbox_transfer","sandbox_withdrawal","internal_transfer"].includes(operation))
    return reply({error:"personal_wallet_operation_not_allowed"},400);
  if(!/^\d{1,15}$/.test(amountMinor)||BigInt(amountMinor)<=0n)return reply({error:"personal_wallet_amount_invalid"},400);
  if(!["NGN","USD"].includes(currencyCode))return reply({error:"personal_wallet_currency_invalid"},400);
  if(!/^[A-Za-z0-9_-]{12,100}$/.test(idempotencyKey)||!/^[A-Za-z0-9_-]{10,120}$/.test(reference))
    return reply({error:"personal_wallet_reference_invalid"},400);
  if(counterparty.length>100||note.length>160)return reply({error:"personal_wallet_text_too_long"},400);
  if(operation!=="sandbox_topup"&&operation!=="internal_transfer"&&!counterparty)return reply({error:"personal_wallet_counterparty_required"},400);
  if(operation==="internal_transfer"&&!/^PB-(PER|BIZ)-[0-9]{10}$/.test(recipientAccountNumber))return reply({error:"internal_transfer_recipient_account_invalid"},400);
  // Self-credit operations are sandbox conveniences; cap a single credit so the demo ledger stays plausible.
  if((operation==="sandbox_topup"||operation==="sandbox_receive")&&BigInt(amountMinor)>MAX_SELF_CREDIT_MINOR)
    return reply({error:"personal_wallet_credit_limit_exceeded",message:"Sandbox credits are limited to 1,000,000 per entry."},400);
  const withinRateLimit=await consumeUserRateLimit(ctx.supabaseAdmin,userId,"personal-wallet",30,60);
  if(!withinRateLimit)return reply({error:"rate_limit_exceeded",retryAfterSeconds:60},429);
  const {data,error}=operation==="internal_transfer"
    ? await ctx.supabaseAdmin.rpc("pb_transfer_sandbox_between_accounts",{
        p_sender_user_id:userId,p_recipient_account_number:recipientAccountNumber,
        p_amount_minor:amountMinor,p_currency_code:currencyCode,p_idempotency_key:idempotencyKey,
        p_reference:reference,p_note:note||null
      })
    : await ctx.supabaseAdmin.rpc("pb_post_sandbox_personal_wallet_operation",{
        p_user_id:userId,p_operation:operation,p_amount_minor:amountMinor,p_currency_code:currencyCode,
        p_idempotency_key:idempotencyKey,p_reference:reference,p_counterparty:counterparty||null,p_note:note||null
      });
  if(error){
    const message=String(error.message||"");
    if(message.includes("insufficient_personal_sandbox_balance"))
      return reply({error:"insufficient_personal_sandbox_balance",message:"Your available sandbox balance is too low."},409);
    if(message.includes("personal_account_required")||message.includes("internal_transfer_sender_account_required"))return reply({error:"personal_account_required"},403);
    if(message.includes("recipient_not_found")||message.includes("self_not_allowed")||message.includes("recipient_account_invalid"))return reply({error:message},400);
    if(message.includes("idempotency_conflict"))return reply({error:"personal_wallet_idempotency_conflict"},409);
    if(message.includes("invalid")||message.includes("not_allowed")||message.includes("required")||message.includes("too_long"))
      return reply({error:"personal_wallet_validation_failed",message},400);
    return reply({error:"personal_wallet_posting_failed",message:"The personal sandbox ledger operation could not be posted."},500);
  }
  return reply({transaction:data});
});
export default { fetch(req:Request){if(req.method==="OPTIONS")return new Response("ok",{headers:corsHeadersFor(req)});return handler(req);} };
