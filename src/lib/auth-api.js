const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const SESSION_KEY = "paybridge-auth-session-v1";

function requireConfig() {
  if (!SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY || SUPABASE_PUBLISHABLE_KEY === "YOUR_SUPABASE_PUBLISHABLE_KEY") {
    throw new Error("PAYBRIDGE authentication is not configured.");
  }
}

function readStoredSession() {
  try {
    const raw = window.sessionStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveSession(session) {
  if (!session?.access_token || !session?.refresh_token) return null;
  const expiresAt = session.expires_at
    ? Number(session.expires_at) * 1000
    : Date.now() + Number(session.expires_in || 3600) * 1000;
  const value = {
    access_token: session.access_token,
    refresh_token: session.refresh_token,
    expires_at: expiresAt,
    user: session.user ?? null
  };
  window.sessionStorage.setItem(SESSION_KEY, JSON.stringify(value));
  return value;
}

function clearSession() {
  window.sessionStorage.removeItem(SESSION_KEY);
}

async function authRequest(path, { method = "GET", body, accessToken } = {}) {
  requireConfig();
  const response = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method,
    headers: {
      apikey: SUPABASE_PUBLISHABLE_KEY,
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(body ? { "Content-Type": "application/json" } : {})
    },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = raw; }
  if (!response.ok) {
    throw new Error(data?.msg || data?.message || data?.error_description || data?.error || response.statusText);
  }
  return data;
}

export async function signUp(email, password, accountType, businessName) {
  // Return email-confirmation links to this deployed app, not the local dev server.
  const redirectTo = `${window.location.origin}/`;
  const data = await authRequest(`signup?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: "POST",
    body: {
      email: String(email).trim().toLowerCase(),
      password,
      data: { account_type: accountType === "personal" ? "personal" : "business", business_name: String(businessName || "").trim() }
    }
  });
  const session = data?.access_token ? saveSession(data) : null;
  return { user: data?.user ?? null, session, confirmationRequired: !session };
}

/** Verify a new signup using the one-time email code from Supabase. */
export async function verifySignupOtp(email, token) {
  const normalizedEmail = String(email).trim().toLowerCase();
  const code = String(token).replace(/\s/g, "");
  if (!/^\d{6,8}$/.test(code)) throw new Error("Enter the verification code from your email.");
  const data = await authRequest("verify", {
    method: "POST",
    body: { type: "email", email: normalizedEmail, token: code }
  });
  const session = saveSession(data);
  if (!session) throw new Error("Email confirmed, but sign-in could not be completed. Please sign in.");
  return { user: data.user, session };
}

export async function signIn(email, password) {
  const data = await authRequest("token?grant_type=password", {
    method: "POST",
    body: { email: String(email).trim().toLowerCase(), password }
  });
  const session = saveSession(data);
  return { user: data.user, session };
}

export async function getSession() {
  const session = readStoredSession();
  if (!session?.refresh_token) return null;
  if (session.expires_at > Date.now() + 60_000) return session;
  try {
    const refreshed = await authRequest("token?grant_type=refresh_token", {
      method: "POST",
      body: { refresh_token: session.refresh_token }
    });
    return saveSession(refreshed);
  } catch {
    clearSession();
    return null;
  }
}

export async function getCurrentUser() {
  // Supabase's default confirmation template verifies the link, then redirects
  // back with the signed-in session in the URL hash (implicit flow).
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const query = new URLSearchParams(window.location.search);
  const callbackError = hash.get("error_description") || hash.get("error") || query.get("error_description") || query.get("error");
  if (callbackError) {
    window.history.replaceState({}, document.title, window.location.pathname);
    throw new Error(callbackError);
  }
  const accessToken = hash.get("access_token");
  const refreshToken = hash.get("refresh_token");
  if (accessToken && refreshToken) {
    saveSession({
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: hash.get("expires_in") || 3600,
      user: null
    });
    window.history.replaceState({}, document.title, window.location.pathname);
  }
  const session = await getSession();
  if (!session) return null;
  try {
    const user = await authRequest("user", { accessToken: session.access_token });
    return { session: { ...session, user }, user };
  } catch {
    clearSession();
    return null;
  }
}
export async function signOut() {
  const session = await getSession();
  try {
    if (session?.access_token) {
      await authRequest("logout", { method: "POST", accessToken: session.access_token });
    }
  } finally {
    clearSession();
  }
}

/** Request another signup confirmation email for an existing unconfirmed account. */
export async function resendConfirmation(email) {
  const redirectTo = `${window.location.origin}/`;
  return authRequest(`resend?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: "POST",
    body: {
      type: "signup",
      email: String(email).trim().toLowerCase()
    }
  });
}


/** Send a password recovery email to the account owner. */
export async function requestPasswordReset(email) {
  const redirectTo = `${window.location.origin}/`;
  return authRequest(`recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
    method: "POST",
    body: { email: String(email).trim().toLowerCase() }
  });
}

/** Verify the one-time recovery code emailed by Supabase. */
export async function verifyPasswordResetOtp(email, token) {
  const normalizedEmail = String(email).trim().toLowerCase();
  const code = String(token).replace(/\\s/g, "");
  if (!/^\\d{6,8}$/.test(code)) throw new Error("Enter the 6–8 digit recovery code from your email.");
  const data = await authRequest("verify", {
    method: "POST",
    body: { type: "recovery", email: normalizedEmail, token: code }
  });
  const session = saveSession(data);
  if (!session) throw new Error("Recovery code verified, but a recovery session could not be created. Request a new code.");
  return { user: data.user ?? null, session };
}

/** Change the password using the short-lived recovery access token. */
export async function updatePassword(newPassword, accessToken) {
  if (String(newPassword).length < 8) throw new Error("Use at least 8 characters for the new password.");
  return authRequest("user", {
    method: "PUT",
    accessToken,
    body: { password: newPassword }
  });
}
