/** Shared per-user, per-function throttling for authenticated Edge Functions. */
export async function consumeUserRateLimit(
  supabaseAdmin: any,
  userId: string,
  scope: string,
  limit = 20,
  windowSeconds = 60
): Promise<boolean> {
  const material = `paybridge:user:${userId}:${scope}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material));
  const keyHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const { data, error } = await supabaseAdmin.rpc("consume_public_payment_rate_limit", {
    p_key_hash: keyHash,
    p_limit: limit,
    p_window_seconds: windowSeconds
  });
  // Fail closed if the shared limiter cannot be reached.
  return !error && data === true;
}
