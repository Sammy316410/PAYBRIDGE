import { useEffect, useState } from "react";
import { createFiatCheckout, listFiatPaymentIntents, verifyFiatCheckout } from "./lib/payments-api.js";
import "./seller.css";

const naira = (value, currency = "NGN") =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency }).format(Number(value) || 0);

const sample = [
  { id: "s1", reference: "SAMPLE-1042", customerName: "Amara O.", amount: "18500", currencyCode: "NGN", status: "simulated_paid" },
  { id: "s2", reference: "SAMPLE-1041", customerName: "Tunde B.", amount: "42000", currencyCode: "NGN", status: "pending" },
  { id: "s3", reference: "SAMPLE-1040", customerName: "Chidi E.", amount: "7500", currencyCode: "NGN", status: "simulated_paid" },
  { id: "s4", reference: "SAMPLE-1039", customerName: "Ngozi A.", amount: "15000", currencyCode: "NGN", status: "underpaid", lastProviderVerification: { reasons: ["amount_mismatch"] } }
];

const isPaid = (item) => !item.refundReview && ["paid", "reconciled", "simulated_paid"].includes(item.status);
const isDead = (item) => ["failed", "expired", "cancelled"].includes(item.status);
const isReview = (item) => ["review", "unknown", "underpaid", "overpaid", "reconciliation_pending"].includes(item.status);

function paymentLabel(item, demoMode) {
  if (item.refundReview) return ["review", "Refund event received · Manual ledger review required · Do not fulfil"];
  if (item.status === "simulated_paid" || (demoMode && isPaid(item))) {
    return ["paid", "Simulated payment · No funds moved"];
  }
  if (isPaid(item)) return ["paid", "Paystack test payment verified · Sandbox only"];
  if (item.status === "failed") return ["dead", "Failed · Do not fulfil"];
  if (item.status === "expired") return ["dead", "Expired · Link is no longer payable"];
  if (item.status === "cancelled") return ["dead", "Cancelled · Do not fulfil"];
  if (isReview(item)) {
    const reasons = item.lastProviderVerification?.reasons || [];
    const labels = { amount_mismatch:"Amount mismatch", currency_mismatch:"Currency mismatch", reference_mismatch:"Reference mismatch", provider_status_not_successful:"Provider has not confirmed success", transaction_not_found:"Transaction not found", verification_unavailable:"Provider verification unavailable" };
    const reason = reasons.map(value => labels[value] || String(value).replaceAll("_"," ")).join(" · ");
    const prefix = demoMode ? "Simulated example · " : "";
    return ["review", prefix + (reason ? "Needs review · " + reason + " · Do not fulfil" : "Needs review · Do not fulfil yet")];
  }
  return ["waiting", "Awaiting provider confirmation · Do not fulfil yet"];
}

export default function SellerHome({ session, user, profile, onSignOut, demoMode = false, onExitDemo }) {
  const [items, setItems] = useState(demoMode ? sample : []);
  const [loading, setLoading] = useState(!demoMode);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ customerName: "", email: "", amount: "" });
  const [latest, setLatest] = useState(null);
  const token = session?.access_token;

  useEffect(() => {
    if (demoMode || !token) return;
    let active = true;
    async function load() {
      try {
        const params = new URLSearchParams(window.location.search);
        const reference = params.get("reference") || params.get("trxref");
        if (reference) {
          window.history.replaceState({}, document.title, window.location.pathname);
          try {
            const result = await verifyFiatCheckout(token, reference);
            if (active && !result.accepted) setNotice("Checkout returned, but Paystack has not confirmed payment. Do not fulfil yet.");
          } catch (error) {
            if (active) setNotice("Checkout returned, but verification could not complete: " + error.message);
          }
        }
        const rows = await listFiatPaymentIntents(token);
        if (active) setItems(rows);
      } catch (error) {
        if (active) setNotice("Could not load your payments: " + error.message);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => { active = false; };
  }, [demoMode, token]);

  useEffect(() => {
    if (demoMode || !token || !items.some((item) => !isPaid(item) && !isDead(item))) return;
    let active = true;
    const refresh = async () => {
      try {
        const rows = await listFiatPaymentIntents(token);
        if (active) setItems(rows);
      } catch (error) {
        if (active) setNotice("Automatic payment refresh failed: " + error.message);
      }
    };
    const timer = window.setInterval(refresh, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [demoMode, token, items]);

  async function createLink(event) {
    event.preventDefault();
    const amount = form.amount.trim();
    if (!form.customerName.trim() || !form.email.trim() || !(Number(amount) > 0)) {
      setNotice("Enter the customer name, a valid email and an amount greater than zero.");
      return;
    }
    setBusy("create");
    setNotice("");
    try {
      let item;
      if (demoMode) {
        const id = "demo-" + Date.now();
        item = { id, reference: id.toUpperCase(), customerName: form.customerName.trim(), amount, currencyCode: "NGN", status: "pending", checkoutUrl: null };
      } else {
        const result = await createFiatCheckout(token, {
          amount, currencyCode: "NGN", email: form.email, customerName: form.customerName,
          idempotencyKey: crypto.randomUUID()
        });
        if (!result.checkoutUrl) throw new Error("No checkout link was returned. Current status: " + result.status + ". Check the existing payment before creating another.");
        item = { id: result.intentId, reference: result.reference, customerName: form.customerName.trim(), amount, currencyCode: "NGN", status: result.status, checkoutUrl: result.checkoutUrl };
      }
      setItems((previous) => [item, ...previous]);
      setLatest(item);
      setForm({ customerName: "", email: "", amount: "" });
      setNotice(demoMode ? "Demo request created locally. It is not a live payment link." : "Sandbox checkout link created.");
    } catch (error) {
      setNotice("Could not create the link: " + error.message);
    } finally {
      setBusy("");
    }
  }

  async function check(item) {
    setBusy(item.id);
    setNotice("");
    try {
      const result = await verifyFiatCheckout(token, item.id);
      setItems((previous) => previous.map((row) => row.id === item.id ? { ...row, status: result.status } : row));
      setNotice(result.accepted
        ? "Paystack verified this test-mode transaction. This is not a live settlement."
        : "Payment is not confirmed. Do not fulfil the order yet.");
    } catch (error) {
      setNotice("Could not check the payment: " + error.message);
    } finally {
      setBusy("");
    }
  }

  function simulate(item) {
    setItems((previous) => previous.map((row) => row.id === item.id ? { ...row, status: "simulated_paid" } : row));
    setNotice("Simulation complete. No money moved and no real payment was received.");
  }

  async function copy(url) {
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Checkout link copied.");
    } catch {
      setNotice("Automatic copy is unavailable. Select and copy the link shown below.");
    }
  }

  const confirmed = items.filter((item) => isPaid(item) && item.currencyCode === "NGN");
  const total = confirmed.reduce((sum, item) => sum + Number(item.amount), 0);
  const waiting = items.filter((item) => ["pending", "processing", "initiated"].includes(item.status)).length;
  const reviewCount = items.filter(isReview).length;
  const shareText = latest?.checkoutUrl
    ? "Hello " + latest.customerName + ", please complete your payment here: " + latest.checkoutUrl
    : "";

  return (
    <main className="seller">
      <header className="seller-header">
        <div className="seller-brand"><span className="seller-mark">↙</span><strong>PAYBRIDGE</strong></div>
        {!demoMode && profile?.account_number && <div className="seller-account-id"><small>BUSINESS ACCOUNT</small><b>{profile.account_number}</b></div>}
        <button type="button" className="link" onClick={demoMode ? onExitDemo : onSignOut}>
          {demoMode ? "Seller sign in" : "Sign out"}
        </button>
      </header>

      <div className={demoMode ? "mode demo-mode" : "mode sandbox-mode"}>
        <span className="mode-dot" />
        {demoMode ? "SANDBOX · FICTIONAL DEMO DATA" : "SANDBOX · PAYSTACK TEST MODE · NO LIVE SETTLEMENT"}
      </div>

      <section className="seller-hero">
        <p className="seller-kicker">PAYMENT COLLECTION</p>
        <h1>Collect payments. Verify before fulfilment.</h1>
        <p>Create a payment link, let your customer pay through Paystack sandbox, then confirm the provider result before fulfilling the order.</p>
      </section>

      <section className="seller-flow" aria-label="Payment verification flow"><span>1. Create link</span><i>→</i><span>2. Customer pays</span><i>→</i><span>3. Webhook + server verify</span><i>→</i><span>4. Ledger + reconciliation</span></section>

      <section className="totals" aria-label="Payment overview">
        <div className="total-card total-primary">
          <span>{demoMode ? "Simulated paid volume" : "Verified test volume"}</span>
          <b>{naira(total)}</b>
          <small>{demoMode ? "Illustrative only · Not real funds" : "Paystack test transactions only"}</small>
        </div>
        <div className="total-card">
          <span>Awaiting provider</span>
          <b>{waiting}</b>
          <small>Pending Paystack confirmation</small>
        </div>
        <div className="total-card">
          <span>Needs review</span>
          <b>{reviewCount}</b>
          <small>Manual review · Do not fulfil</small>
        </div>
      </section>

      <form className="seller-form" onSubmit={createLink}>
        <div className="form-heading">
          <div><p className="seller-kicker">CREATE A REQUEST</p><h2>New payment link</h2></div>
        </div>
        <label>Customer name
          <input required autoComplete="name" value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} placeholder="e.g. Amara Okafor" />
        </label>
        <label>Customer email
          <input required type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="customer@example.com" />
        </label>
        <label>Amount to collect
          <div className="amount-field"><span>₦</span><input required type="number" inputMode="decimal" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} placeholder="0.00" /></div>
        </label>
        <button className="primary" type="submit" disabled={busy === "create"}>
          {busy === "create" ? "Creating secure request…" : "Create payment link"}
          <span aria-hidden="true">↗</span>
        </button>
        <p className="form-footnote">Checkout is handled by the payment provider. PAYBRIDGE checks the transaction status; it does not hold funds.</p>
      </form>

      {latest && (
        <section className="share-card" aria-live="polite">
          <p className="seller-kicker">YOUR LATEST REQUEST</p>
          <h2>Ready to share with {latest.customerName}</h2>
          {latest.checkoutUrl ? (
            <>
              <p className="url">{latest.checkoutUrl}</p>
              <div className="share-actions">
                <button type="button" onClick={() => copy(latest.checkoutUrl)}>Copy checkout link</button>
                <a href={"https://wa.me/?text=" + encodeURIComponent(shareText)} target="_blank" rel="noreferrer">Share on WhatsApp ↗</a>
              </div>
            </>
          ) : <p>This is a local demo request. It has no real checkout link. Use the simulation control in its payment row to demonstrate the status flow.</p>}
        </section>
      )}

      {notice && <p className="notice" role="status" aria-live="polite">{notice}</p>}

      <section className="payments-section">
        <div className="payments-heading"><div><p className="seller-kicker">ACTIVITY</p><h2>Paystack checkout requests</h2></div><span>{items.length} records</span></div>
        {loading && <div className="empty-state">Loading your payment activity…</div>}
        {!loading && !items.length && <div className="empty-state"><strong>No payment requests yet</strong><p>Create your first payment link above. New requests will appear here.</p></div>}
        <div className="payment-list">
          {items.map((item) => {
            const [tone, statusText] = paymentLabel(item, demoMode);
            return (
              <article className="payment-card" key={item.id}>
                <div className="payment-topline">
                  <div><b>{item.customerName || "Customer payment"}</b><small>{item.reference}</small></div>
                  <strong>{naira(item.amount, item.currencyCode)}</strong>
                </div>
                <p className={"status " + tone}><span className="status-dot" />{statusText}</p>
                {!item.refundReview && !isPaid(item) && !isDead(item) && !(demoMode && isReview(item)) && (demoMode
                  ? <button type="button" className="secondary-action" onClick={() => simulate(item)}>Simulate status change</button>
                  : <button type="button" className="secondary-action" disabled={busy === item.id} onClick={() => check(item)}>{busy === item.id ? "Checking provider…" : "Verify with Paystack"}</button>)}
              </article>
            );
          })}
        </div>
      </section>

      <footer className="seller-footer">PAYBRIDGE · Sandbox prototype · No live funds are moved</footer>
    </main>
  );
}
