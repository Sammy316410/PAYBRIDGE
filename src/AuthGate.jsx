import { useEffect, useState } from "react";
import Shell from "./Shell.jsx";
import { getCurrentUser, resendConfirmation, signIn, signOut, signUp } from "./lib/auth-api.js";
import { ensureMerchantProfile } from "./lib/payments-api.js";
import "./auth.css";

export default function AuthGate() {
  const [session, setSession] = useState(null);
  const [demoMode, setDemoMode] = useState(true);
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(true);
  const [mode, setMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [canResend, setCanResend] = useState(false);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    let active = true;
    getCurrentUser()
      .then((result) => {
        if (!active) return;
        if (result) {
          setSession(result.session);
          setUser(result.user);
        }
      })
      .catch(() => {})
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, []);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    if (mode === "signup" && !businessName.trim()) {
      setError("Enter your business name.");
      return;
    }
    setLoading(true);
    try {
      if (mode === "signup") {
        const result = await signUp(email, password, businessName);
        if (result.session) {
          await ensureMerchantProfile(result.session.access_token, result.user);
          setSession(result.session);
          setUser(result.user);
        } else {
          setCanResend(true);
          setMessage("If this address is registered, a confirmation email may be sent. Check your inbox and spam folder.");
        }
      } else {
        const result = await signIn(email, password);
        await ensureMerchantProfile(result.session.access_token, result.user);
        setSession(result.session);
        setUser(result.user);
      }
    } catch (err) {
      if (mode === "signup") setCanResend(true);
      setError(err instanceof Error ? err.message : "Authentication failed. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResendConfirmation() {
    setError("");
    setMessage("");
    setResending(true);
    try {
      await resendConfirmation(email);
      setMessage("Confirmation request submitted. Check your inbox and spam folder. If no email arrives, the project email provider must be configured by its administrator.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request another confirmation email.");
    } finally {
      setResending(false);
    }
  }

  async function handleSignOut() {
    await signOut();
    setSession(null);
    setUser(null);
    setMode("signin");
  }

  if (checking) {
    return <div className="auth-loading"><div className="auth-spinner" />Checking secure workspace…</div>;
  }

  if (session && user) {
    return <Shell session={session} user={user} onSignOut={handleSignOut} />;
  }

  // A customer coming back from checkout has no seller session. Never claim the payment succeeded here.
  const params = new URLSearchParams(window.location.search);
  if (params.has("reference") || params.has("trxref")) {
    return (
      <main className="auth-shell">
        <section className="auth-panel">
          <h1>Back from checkout</h1>
          <p className="auth-intro">This page does not confirm payment. The seller will check it with Paystack before releasing your order.</p>
        </section>
      </main>
    );
  }

  if (demoMode) return <Shell demoMode onExitDemo={() => setDemoMode(false)} />;

  return (
    <main className="auth-shell">
      <section className="auth-panel">
        <div className="auth-brand">
          <span className="auth-brand-mark">↙</span>
          <span>paybridge</span>
        </div>
        <div className="auth-eyebrow">MERCHANT WORKSPACE</div>
        <h1>{mode === "signup" ? "Create your workspace" : "Welcome back"}</h1>
        <p className="auth-intro">
          {mode === "signup"
            ? "Set up a secure workspace to create and verify payment requests."
            : "Sign in to manage your payment requests and verification activity."}
        </p>
        <form className="auth-form" onSubmit={submit}>
          {mode === "signup" && (
            <label>
              Business name
              <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Your business" autoComplete="organization" />
            </label>
          )}
          <label>
            Email address
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" autoComplete="email" required />
          </label>
          <label>
            Password
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" autoComplete={mode === "signup" ? "new-password" : "current-password"} required />
          </label>
          {error && <div className="auth-alert auth-error" role="alert">{error}</div>}
          {message && <div className="auth-alert auth-message" role="status">{message}</div>}
          {canResend && mode === "signup" && (
            <button type="button" className="auth-demo-button" onClick={handleResendConfirmation} disabled={resending || !email.trim()}>
              {resending ? "Requesting email…" : "Resend confirmation email"}
            </button>
          )}
          <button className="auth-submit" type="submit" disabled={loading}>
            {loading ? "Please wait…" : mode === "signup" ? "Create workspace" : "Sign in"}
          </button>
        </form>
        <div className="auth-switch">
          {mode === "signup" ? "Already have a workspace?" : "New to PAYBRIDGE?"}
          <button type="button" onClick={() => { setMode(mode === "signup" ? "signin" : "signup"); setError(""); setMessage(""); }}>
            {mode === "signup" ? "Sign in" : "Create an account"}
          </button>
        </div>
        <button type="button" className="auth-demo-button" onClick={() => setDemoMode(true)}>
          Back to the demo
        </button>
        <div className="auth-footnote"><span className="auth-live-dot" />Sandbox environment · No real funds are moved</div>
      </section>
    </main>
  );
}
