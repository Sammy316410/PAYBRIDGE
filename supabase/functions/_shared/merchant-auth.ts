export async function requireBusinessAccount(ctx: any, userId: string) {
  const { data, error } = await ctx.supabaseAdmin
    .from("merchant_profiles")
    .select("account_type")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) return { ok: false, status: 500, error: "account_type_lookup_failed" };
  if (!data || data.account_type !== "business") {
    return { ok: false, status: 403, error: "business_account_required" };
  }
  return { ok: true, status: 200, error: null };
}
