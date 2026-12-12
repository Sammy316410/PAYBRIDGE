import { useCallback, useEffect, useState } from "react";
import { ArrowRight, RefreshCw, ShieldCheck } from "lucide-react";
import { formatCurrency } from "./lib/currency.js";
import "./public-payment.css";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

function formatAmount(amount, currency) {
  try { return formatCurrency(amount, currency, "en-NG"); }
  catch { return String(amount) + " " + currency; }
}

export default function PublicPaymentPage() {
  const pathReference = decodeURIComponent(window.location.pathname.split("/").filter(Boolean).at(-1) || "");
  const params = new URLSearchParams(window.location.search);
  const reference = pathReference || params.get("reference") || params.get("trxref") || "";
  const [payment, setPayment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [opening, setOpening] = useState(false);

  const load = useCallback(async () => {
    if (!reference) { setError("This payment link is incomplete."); setLoading(false); return; }
    if (!SUPABASE_URL || !SUPABASE_KEY) { setError("PAYBRIDGE payment service is not configured."); setLoading(false); return; }
    setError("");
    try {
      const url = new URL(SUPABASE_URL + "/functions/v1/get-public-payment");
      url.searchParams.set("reference", reference);
      const response = await fetch(url, { headers: { apikey: SUPABASE_KEY } });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "We could not find this payment request.");
      setPayment(data);
    } catch (err) {
      setError(err.message || "Could not load this payment request.");
    } finally { setLoading(false); }
  }, [reference]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!payment || !["pending", "processing", "unknown"].includes(payment.status)) return;
    const timer = window.setInterval(load, 7000);
    return () => window.clearInterval(timer);
  }, [payment, load]);

  function continueToCheckout() {
    if (!payment?.checkoutUrl || !payment.checkoutUrl.startsWith("https://checkout.paystack.com/")) return;
    setOpening(true);
    window.location.assign(payment.checkoutUrl);
  }

  const completed = payment && ["paid", "reconciled"].includes(payment.status);
  const unavailable = payment && ["failed", "expired", "cancelled", "review", "underpaid", "overpaid"].includes(payment.status);

  return <main className="public-pay-shell">
    <header className="public-pay-header"><span className="public-pay-mark" aria-hidden="true">P</span><strong>paybridge</strong><span className="public-pay-secure"><ShieldCheck size={15} aria-hidden="true"/> SECURE REQUEST</span></header>
    <section className="public-pay-card" aria-labelledby="payment-request-heading">
      <div className="public-pay-eyebrow" id="payment-request-heading">PAYMENT REQUEST</div>
      {loading ? <div className="public-pay-loading" role="status" aria-live="polite" aria-busy="true"><span className="public-pay-spinner" aria-hidden="true"/>Loading secure payment details…</div> : error ? <>
        <h1>Payment link unavailable</h1><p className="public-pay-muted" role="alert">{error}</p><button type="button" className="public-pay-secondary" aria-label="Retry loading payment details" onClick={load}><RefreshCw size={16}/> Try again</button>
      </> : <>
        <p className="public-pay-business">{payment.businessName || "PAYBRIDGE business"}</p>
        <h1>{formatAmount(payment.amount, payment.currencyCode)}</h1>
        <div role="status" aria-live="polite" className={"public-pay-status " + (completed ? "is-paid" : unavailable ? "is-review" : "")}>{completed ? "Payment verified" : unavailable ? "Payment needs attention" : "Awaiting payment"}</div>
        <div className="public-pay-details"><div><span>Reference</span><b>{payment.reference}</b></div><div><span>Payment method</span><b>Secure checkout</b></div><div><span>Provider</span><b>Paystack · Sandbox</b></div></div>
        {completed ? <p className="public-pay-message">This payment has been confirmed by the provider. You can close this page.</p>
          : unavailable ? <p className="public-pay-message">This request is not currently available for checkout. Please contact the business that sent you the link.</p>
          : payment.checkoutUrl ? <><p className="public-pay-message">You are paying through PAYBRIDGE. Continue to Paystack's secure checkout when you're ready. This is a sandbox test payment; no live funds will move.</p><button type="button" className="public-pay-primary" aria-label="Continue to Paystack sandbox checkout" disabled={opening} onClick={continueToCheckout}>{opening ? "Opening secure checkout…" : "Continue to secure checkout"}<ArrowRight size={17}/></button></>
          : <p className="public-pay-message">The secure checkout is being prepared. Refresh this page in a moment.</p>}
        <button type="button" className="public-pay-refresh" aria-label="Refresh payment status" onClick={load}><RefreshCw size={14}/> Refresh payment status</button>
      </>}
    </section>
    <footer className="public-pay-footer">PAYBRIDGE · Payments made clear · Sandbox environment</footer>
  </main>;
}
