const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

function requireConfig() {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || SUPABASE_PUBLISHABLE_KEY === "YOUR_SUPABASE_PUBLISHABLE_KEY") {
    throw new Error("PAYBRIDGE backend is not configured. Add the Supabase URL and publishable key to your environment.");
  }
}

function headers(accessToken, extra = {}) {
  requireConfig();
  if (!accessToken) throw new Error("A signed-in merchant session is required.");
  return {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Authorization: `Bearer ${accessToken}`,
    "Content-Type": "application/json",
    ...extra
  };
}

async function parseResponse(response) {
  const body = await response.text();
  let data = null;
  try { data = body ? JSON.parse(body) : null; } catch { data = body; }
  if (!response.ok) {
    const message = data?.message || data?.hint || data?.details || data?.error_description || data?.error || response.statusText;
    throw new Error(`PAYBRIDGE API error (${response.status}): ${message}`);
  }
  return data;
}

/** Load only the signed-in merchant's requests; RLS enforces ownership. */
export async function listPaymentRequests(accessToken) {
  const url = new URL(`${SUPABASE_URL}/rest/v1/payment_requests`);
  url.searchParams.set("select", "id,reference,amount,asset,network,destination,description,status,expires_at,metadata,created_at,updated_at");
  url.searchParams.set("order", "created_at.desc");
  const response = await fetch(url, { headers: headers(accessToken) });
  return parseResponse(response);
}

/** Create a request for the currently authenticated merchant. */
export async function createPaymentRequest(accessToken, input) {
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error("Amount must be greater than zero.");
  const payload = {
    merchant_id: input.merchantId,
    reference: input.reference,
    idempotency_key: input.idempotencyKey || null,
    amount,
    asset: String(input.asset || "").trim().toUpperCase(),
    network: String(input.network || "").trim(),
    destination: String(input.destination || "").trim(),
    description: input.description || null,
    expires_at: input.expiresAt || null,
    metadata: input.metadata || {}
  };
  if (!payload.merchant_id || !payload.reference || !payload.asset || !payload.network || !payload.destination) {
    throw new Error("Merchant, reference, asset, network and destination are required.");
  }
  const response = await fetch(`${SUPABASE_URL}/rest/v1/payment_requests`, {
    method: "POST",
    headers: headers(accessToken, { Prefer: "return=representation" }),
    body: JSON.stringify(payload)
  });
  const rows = await parseResponse(response);
  return rows?.[0] ?? null;
}

/** Update merchant-editable metadata only; payment status is server-controlled. */
export async function updatePaymentRequest(accessToken, id, changes) {
  const allowed = {};
  if (Object.hasOwn(changes, "description")) allowed.description = changes.description;
  if (Object.hasOwn(changes, "expiresAt")) allowed.expires_at = changes.expiresAt;
  if (Object.hasOwn(changes, "metadata")) allowed.metadata = changes.metadata;
  if (Object.keys(allowed).length === 0) throw new Error("No editable fields supplied.");
  const url = new URL(`${SUPABASE_URL}/rest/v1/payment_requests`);
  url.searchParams.set("id", `eq.${id}`);
  const response = await fetch(url, {
    method: "PATCH",
    headers: headers(accessToken, { Prefer: "return=representation" }),
    body: JSON.stringify(allowed)
  });
  const rows = await parseResponse(response);
  return rows?.[0] ?? null;
}

/** Submit a sandbox event to the authenticated server-side verifier. */
export async function verifySandboxPayment(accessToken, input) {
  requireConfig();
  if (!accessToken) throw new Error("A signed-in merchant session is required.");
  const response = await fetch(`${SUPABASE_URL}/functions/v1/verify-payment-event`, {
    method: "POST",
    headers: headers(accessToken),
    body: JSON.stringify({
      paymentRequestId: input.paymentRequestId,
      transactionHash: input.transactionHash,
      amount: input.amount,
      asset: input.asset,
      network: input.network,
      destination: input.destination,
      reference: input.reference,
      confirmations: input.confirmations ?? 0,
      blockNumber: input.blockNumber ?? null
    })
  });
  return parseResponse(response);
}

/** Create or refresh the signed-in merchant's own profile. */
export async function ensureMerchantProfile(accessToken, user) {
  if (!user?.id) throw new Error("A merchant account is required.");
  const url = new URL(`${SUPABASE_URL}/rest/v1/merchant_profiles`);
  url.searchParams.set("select", "user_id,business_name,contact_email");
  url.searchParams.set("user_id", `eq.${user.id}`);
  const lookup = await fetch(url, { headers: headers(accessToken) });
  const rows = await parseResponse(lookup);
  const profile = {
    business_name: user.user_metadata?.business_name || user.email?.split("@")[0] || "Merchant",
    contact_email: user.email || null
  };
  if (rows?.length) {
    const updateUrl = new URL(`${SUPABASE_URL}/rest/v1/merchant_profiles`);
    updateUrl.searchParams.set("user_id", `eq.${user.id}`);
    const updated = await fetch(updateUrl, {
      method: "PATCH",
      headers: headers(accessToken, { Prefer: "return=representation" }),
      body: JSON.stringify(profile)
    });
    return (await parseResponse(updated))?.[0] ?? rows[0];
  }
  const created = await fetch(`${SUPABASE_URL}/rest/v1/merchant_profiles`, {
    method: "POST",
    headers: headers(accessToken, { Prefer: "return=representation" }),
    body: JSON.stringify({ user_id: user.id, ...profile })
  });
  return (await parseResponse(created))?.[0] ?? null;
}

/** Create a Paystack sandbox checkout from the authenticated merchant workspace. */
export async function createFiatCheckout(accessToken, input) {
  requireConfig();
  const response = await fetch(`${SUPABASE_URL}/functions/v1/create-fiat-checkout`, {
    method: "POST",
    headers: headers(accessToken),
    body: JSON.stringify({
      amount: String(input.amount),
      currencyCode: String(input.currencyCode || "").toUpperCase(),
      email: String(input.email || "").trim().toLowerCase(),
      customerName: String(input.customerName || "").trim(),
      countryCode: input.countryCode || null,
      idempotencyKey: input.idempotencyKey
    })
  });
  return parseResponse(response);
}

/** Ask the provider-backed verifier to reconcile one previously created intent. */
export async function verifyFiatCheckout(accessToken, intentIdOrReference) {
  requireConfig();
  const value = String(intentIdOrReference || "").trim();
  const body = /^[0-9a-f-]{36}$/i.test(value) ? { intentId: value } : { reference: value };
  const response = await fetch(`${SUPABASE_URL}/functions/v1/verify-fiat-checkout`, {
    method: "POST",
    headers: headers(accessToken),
    body: JSON.stringify(body)
  });
  return parseResponse(response);
}

/** Load the signed-in merchant's provider-backed fiat intents. */
export async function listFiatPaymentIntents(accessToken) {
  requireConfig();
  const response = await fetch(`${SUPABASE_URL}/functions/v1/list-fiat-intents`, {
    method: "GET",
    headers: headers(accessToken)
  });
  const data = await parseResponse(response);
  return data?.intents ?? [];
}


/** Load reconciliation findings belonging only to the signed-in merchant. */
export async function listMerchantReconciliation(accessToken) {
  requireConfig();
  const response = await fetch(`${SUPABASE_URL}/functions/v1/merchant-reconciliation`, {
    method: "GET",
    headers: headers(accessToken)
  });
  const data = await parseResponse(response);
  return data?.items ?? [];
}

/** Run a bounded Paystack sandbox reconciliation for the signed-in merchant. */
export async function runMerchantReconciliation(accessToken, limit = 25, offset = 0) {
  requireConfig();
  const response = await fetch(`${SUPABASE_URL}/functions/v1/merchant-reconciliation`, {
    method: "POST",
    headers: headers(accessToken),
    body: JSON.stringify({ limit: Math.min(25, Math.max(1, Number(limit) || 25)), offset: Math.max(0, Number(offset) || 0) })
  });
  return parseResponse(response);
}


/** Read the signed-in user's account identity. */
export async function getAccountProfile(accessToken, user) {
  if (!user?.id) throw new Error("A signed-in account is required.");
  const url = new URL(`${SUPABASE_URL}/rest/v1/merchant_profiles`);
  url.searchParams.set("select", "user_id,business_name,contact_email,account_type,account_number");
  url.searchParams.set("user_id", `eq.${user.id}`);
  const rows = await parseResponse(await fetch(url, { headers: headers(accessToken) }));
  return rows?.[0] ?? null;
}

/** Create a typed profile once. The database, not the browser, generates the account number. */
export async function ensureAccountProfile(accessToken, user, accountType = "business", businessName = "") {
  const existing = await getAccountProfile(accessToken, user);
  if (existing) return existing;
  const type = accountType === "personal" ? "personal" : "business";
  const response = await fetch(`${SUPABASE_URL}/rest/v1/merchant_profiles`, {
    method: "POST",
    headers: headers(accessToken, { Prefer: "return=representation" }),
    body: JSON.stringify({
      user_id: user.id,
      account_type: type,
      business_name: type === "business" ? String(businessName || user.user_metadata?.business_name || user.email?.split("@")[0] || "Business").trim() : "Personal account",
      contact_email: user.email || null
    })
  });
  const rows = await parseResponse(response);
  return rows?.[0] ?? await getAccountProfile(accessToken, user);
}


/** Load the authenticated user's Paystack bank directory through a server-side sandbox function. */
export async function listPaystackBanks(accessToken, countryCode = "NG") {
  requireConfig();
  const url = new URL(`${SUPABASE_URL}/functions/v1/list-paystack-banks`);
  url.searchParams.set("countryCode", String(countryCode || "NG").toUpperCase());
  const response = await fetch(url, { method: "GET", headers: headers(accessToken) });
  const data = await parseResponse(response);
  return Array.isArray(data?.banks) ? data.banks : [];
}


/** Resolve Paystack's documented NG sandbox fixture on the server. */
export async function resolvePaystackSandboxRecipient(accessToken, input) {
  requireConfig();
  const response = await fetch(`${SUPABASE_URL}/functions/v1/paystack-sandbox-transfer`, {
    method: "POST",
    headers: headers(accessToken),
    body: JSON.stringify({ action: "resolve", ...input })
  });
  return parseResponse(response);
}

/** Initiate an idempotent, bounded Paystack test-mode bank transfer. */
export async function createPaystackSandboxTransfer(accessToken, input) {
  requireConfig();
  const response = await fetch(`${SUPABASE_URL}/functions/v1/paystack-sandbox-transfer`, {
    method: "POST",
    headers: headers(accessToken),
    body: JSON.stringify({ action: "send", ...input })
  });
  return parseResponse(response);
}

/** Retrieve Paystack's authoritative status for an earlier sandbox transfer. */
export async function verifyPaystackSandboxTransfer(accessToken, input) {
  requireConfig();
  const response = await fetch(`${SUPABASE_URL}/functions/v1/paystack-sandbox-transfer`, {
    method: "POST",
    headers: headers(accessToken),
    body: JSON.stringify({ action: "verify", ...input })
  });
  return parseResponse(response);
}


/** Load posted journal entries for the authenticated Business account only. */
export async function listMerchantLedger(accessToken) {
  requireConfig();
  const response = await fetch(`${SUPABASE_URL}/functions/v1/merchant-ledger`, {
    method: "GET",
    headers: headers(accessToken)
  });
  const data = await parseResponse(response);
  return data?.transactions ?? [];
}


/** Load the authoritative posted merchant-payable balance by currency. */
export async function getMerchantBalance(accessToken) {
  requireConfig();
  const response = await fetch(`${SUPABASE_URL}/functions/v1/merchant-balance`, {
    method: "GET",
    headers: headers(accessToken)
  });
  const data = await parseResponse(response);
  return Array.isArray(data?.balances) ? data.balances : [];
}


/** Post a sandbox-only business wallet operation to the server-side double-entry ledger. */
export async function postSandboxWalletOperation(accessToken, input) {
  requireConfig();
  const response = await fetch(`${SUPABASE_URL}/functions/v1/sandbox-wallet-operation`, {
    method: "POST",
    headers: headers(accessToken),
    body: JSON.stringify({
      operation: input.operation,
      amountMinor: String(input.amountMinor),
      currencyCode: String(input.currencyCode || "").toUpperCase(),
      idempotencyKey: input.idempotencyKey,
      reference: input.reference,
      counterparty: input.counterparty || "",
      note: input.note || ""
    })
  });
  const data = await parseResponse(response);
  return data?.transaction ?? data;
}


/** Load the signed-in Personal account's sandbox wallet balance and history. */
export async function getPersonalWallet(accessToken) {
  requireConfig();
  const response = await fetch(`${SUPABASE_URL}/functions/v1/personal-wallet`, { method:"GET", headers:headers(accessToken) });
  return parseResponse(response);
}

/** Post one sandbox-only personal wallet operation. */
export async function postPersonalWalletOperation(accessToken, input) {
  requireConfig();
  const response = await fetch(`${SUPABASE_URL}/functions/v1/personal-wallet`, {
    method:"POST", headers:headers(accessToken),
    body:JSON.stringify({
      operation:input.operation, amountMinor:String(input.amountMinor),
      currencyCode:String(input.currencyCode||"NGN").toUpperCase(),
      idempotencyKey:input.idempotencyKey, reference:input.reference,
      recipientAccountNumber:input.recipientAccountNumber||"",
      counterparty:input.counterparty||"", note:input.note||""
    })
  });
  const data=await parseResponse(response);
  return data?.transaction??data;
}
