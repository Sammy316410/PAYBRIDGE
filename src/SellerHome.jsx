import { useEffect, useState } from "react";
import { createFiatCheckout, listFiatPaymentIntents, verifyFiatCheckout } from "./lib/payments-api.js";
import "./seller.css";

const naira = (value, currency = "NGN") =>
  new Intl.NumberFormat("en-NG", { style: "currency", currency }).format(value);

const sample = [
  { id: "s1", reference: "SAMPLE-1042", customerName: "Amara O.", amount: "18500", currencyCode: "NGN", status: "paid" },
  { id: "s2", reference: "SAMPLE-1041", customerName: "Tunde B.", amount: "42000", currencyCode: "NGN", status: "pending" },
  { id: "s3", reference: "SAMPLE-1040", customerName: "Chidi E.", amount: "7500", currencyCode: "NGN", status: "paid" }
];

const isPaid = (item) => item.status === "paid" || item.status === "reconciled";
const isDead = (item) => ["failed", "expired", "cancelled"].includes(item.status);
const isReview = (item) => ["review", "reconciliation_pending"].includes(item.status);

function label(item) {
  if (isPaid(item)) return ["paid", "Paid. Safe to deliver"];
  if (isDead(item)) return ["dead", "Failed. Do not deliver"];
  if (isReview(item)) return ["review", "Check manually. Do not deliver yet"];
  return ["waiting", "Not paid yet. Do not deliver"];
}

export default function SellerHome({ session, user, onSignOut, demoMode = false, onExitDemo }) {
  const [items, setItems] = useState(demoMode ? sample : []);
  const [loading, setLoading] = useState(!demoMode);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ customerName: "", email: "", amount: "" });
  const [latest, setLatest] = useState(null);
  const token = session?.access_token;

  useEffect(() => {
    if (demoMode) return;
    let active = true;
    async function load() {
      try {
        // A seller who returns from checkout in the same tab gets that payment checked first.
        const params = new URLSearchParams(window.location.search);
        const reference = params.get("reference") || params.get("trxref");
        if (reference) {
          window.history.replaceState({}, document.title, window.location.pathname);
          await verifyFiatCheckout(token, reference).catch(() => {});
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

  async function createLink(event) {
    event.preventDefault();
    const amount = form.amount.trim();
    if (!(Number(amount) > 0)) { setNotice("Enter an amount greater than zero."); return; }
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
        if (!result.checkoutUrl) throw new Error("No payment link was returned. Status: " + result.status);
        item = { id: result.intentId, reference: result.reference, customerName: form.customerName.trim(), amount, currencyCode: "NGN", status: result.status, checkoutUrl: result.checkoutUrl };
      }
      setItems((previous) => [item, ...previous]);
      setLatest(item);
      setForm({ customerName: "", email: "", amount: "" });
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
      setNotice(result.accepted ? "Paystack confirmed this payment." : "Paystack has not confirmed this payment.");
    } catch (error) {
      setNotice("Could not check the payment: " + error.message);
    } finally {
      setBusy("");
    }
  }

  function simulate(item) {
    setItems((previous) => previous.map((row) => row.id === item.id ? { ...row, status: "paid" } : row));
    setNotice("Simulated payment. No money moved.");
  }

  async function copy(url) {
    try { await navigator.clipboard.writeText(url); setNotice("Link copied."); }
    catch { setNotice("Press and hold the link to copy it."); }
  }

  const confirmed = items.filter((item) => isPaid(item) && item.currencyCode === "NGN");
  const total = confirmed.reduce((sum, item) => sum + Number(item.amount), 0);
  const waiting = items.filter((item) => !isPaid(item) && !isDead(item)).length;
  const shareText = latest?.checkoutUrl
    ? `Hello ${latest.customerName}, please pay ${naira(latest.amount)} here: ${latest.checkoutUrl}`
    : "";

  return (
    <main className="seller">
      <header>
        <strong>paybridge</strong>
        <button className="link" onClick={demoMode ? onExitDemo : onSignOut}>
          {demoMode ? "Seller sign in" : "Sign out"}
        </button>
      </header>
      <p className="mode">{demoMode ? "Demo with sample data. No money moves." : `Paystack test mode · ${user?.email}`}</p>
      <h1>Don't release goods until payment is confirmed.</h1>

      <section className="totals">
        <div><span>Confirmed</span><b>{naira(total)}</b></div>
        <div><span>Not confirmed</span><b>{waiting}</b></div>
      </section>

      <form onSubmit={createLink}>
        <h2>New payment link</h2>
        <label>Customer name<input required value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} /></label>
        <label>Customer email<input required type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></label>
        <label>Amount (₦)<input required type="number" inputMode="decimal" min="0.01" step="0.01" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></label>
        <button className="primary" disabled={busy === "create"}>{busy === "create" ? "Creating…" : "Create payment link"}</button>
      </form>

      {latest && (
        <section className="share">
          <h2>Send this to {latest.customerName}</h2>
          {latest.checkoutUrl ? (
            <>
              <p className="url">{latest.checkoutUrl}</p>
              <button onClick={() => copy(latest.checkoutUrl)}>Copy link</button>
              <a href={"https://wa.me/?text=" + encodeURIComponent(shareText)} target="_blank" rel="noreferrer">Share on WhatsApp</a>
            </>
          ) : <p>Demo mode creates no real link. Use "Simulate payment" below.</p>}
        </section>
      )}

      {notice && <p className="notice" role="status">{notice}</p>}

      <section>
        <h2>Payments</h2>
        {loading && <p>Loading…</p>}
        {!loading && !items.length && <p>No payments yet.</p>}
        {items.map((item) => {
          const [tone, text] = label(item);
          return (
            <article key={item.id}>
              <div><b>{item.customerName}</b><b>{naira(item.amount, item.currencyCode)}</b></div>
              <small>{item.reference}</small>
              <p className={"status " + tone}>{text}</p>
              {!isPaid(item) && !isDead(item) && (demoMode
                ? <button onClick={() => simulate(item)}>Simulate payment</button>
                : <button disabled={busy === item.id} onClick={() => check(item)}>{busy === item.id ? "Checking…" : "Check payment"}</button>)}
            </article>
          );
        })}
      </section>
    </main>
  );
}
