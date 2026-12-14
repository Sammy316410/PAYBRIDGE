import { useState } from "react";
import { ArrowDownToLine, ArrowUpRight, PlusCircle, ShieldCheck } from "lucide-react";
import { postSandboxWalletOperation } from "./lib/payments-api.js";
import { currencyFractionDigits, fromMinorUnits, formatCurrency } from "./lib/currency.js";
import "./business-wallet-actions.css";

const CURRENCIES = ["NGN", "USD", "GHS", "ZAR", "KES"];
const LABELS = {
  sandbox_topup: "Add sandbox funds",
  sandbox_send: "Send",
  sandbox_withdrawal: "Withdraw"
};

function toMinorUnits(value, currency) {
  const raw = String(value || "").trim();
  if (!/^\d+(\.\d+)?$/.test(raw)) throw new Error("Enter a valid amount.");
  const digits = currencyFractionDigits(currency);
  const [whole, fraction = ""] = raw.split(".");
  if (fraction.length > digits) throw new Error("This currency supports " + digits + " decimal places.");
  const minor = BigInt(whole) * (10n ** BigInt(digits)) + BigInt((fraction + "0".repeat(digits)).slice(0, digits) || "0");
  if (minor <= 0n || minor > 100000000000000n) throw new Error("Enter an amount within the supported sandbox limit.");
  return minor.toString();
}

export default function BusinessWalletActions({ accessToken, onPosted }) {
  const [operation, setOperation] = useState("sandbox_topup");
  const [currency, setCurrency] = useState("NGN");
  const [amount, setAmount] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  async function submit(event) {
    event.preventDefault();
    setError("");
    setSuccess("");
    if (operation !== "sandbox_topup" && !counterparty.trim()) {
      setError("Add a recipient or destination label for this simulation.");
      return;
    }
    let amountMinor;
    try {
      amountMinor = toMinorUnits(amount, currency);
    } catch (problem) {
      setError(problem.message || "Enter a valid amount.");
      return;
    }
    setBusy(true);
    try {
      const key = "pbwallet_" + crypto.randomUUID().replaceAll("-", "");
      const reference = "PBSBX" + crypto.randomUUID().replaceAll("-", "").slice(0, 18).toUpperCase();
      const result = await postSandboxWalletOperation(accessToken, {
        operation, amountMinor, currencyCode: currency,
        idempotencyKey: key, reference,
        counterparty: counterparty.trim(), note: note.trim()
      });
      setSuccess(LABELS[operation] + " posted · " + formatCurrency(fromMinorUnits(result.amountMinor, currency), currency) + " · " + result.reference);
      setAmount("");
      setCounterparty("");
      setNote("");
      await onPosted?.();
    } catch (problem) {
      setError(problem.message || "The sandbox operation could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="business-wallet-actions" aria-label="Sandbox wallet actions">
    <div className="business-wallet-actions-heading">
      <div><span className="business-wallet-eyebrow">SANDBOX WALLET</span><h3>Move balance in your ledger</h3><p>Each action posts a balanced journal and refreshes your available balance.</p></div>
      <span className="business-wallet-safe"><ShieldCheck size={14}/> Test mode only</span>
    </div>
    <div className="business-wallet-tabs" role="group" aria-label="Wallet operation">
      <button type="button" className={operation === "sandbox_topup" ? "active" : ""} onClick={() => setOperation("sandbox_topup")}><PlusCircle size={16}/>Add funds</button>
      <button type="button" className={operation === "sandbox_send" ? "active" : ""} onClick={() => setOperation("sandbox_send")}><ArrowUpRight size={16}/>Send</button>
      <button type="button" className={operation === "sandbox_withdrawal" ? "active" : ""} onClick={() => setOperation("sandbox_withdrawal")}><ArrowDownToLine size={16}/>Withdraw</button>
    </div>
    <form className="business-wallet-form" onSubmit={submit}>
      <label>Amount and currency<div className="business-wallet-amount-row"><input aria-label="Amount" inputMode="decimal" autoComplete="off" placeholder="0.00" value={amount} onChange={event => setAmount(event.target.value)} required/><select aria-label="Currency" value={currency} onChange={event => setCurrency(event.target.value)}>{CURRENCIES.map(code => <option key={code} value={code}>{code}</option>)}</select></div></label>
      {operation !== "sandbox_topup" && <label>{operation === "sandbox_send" ? "Recipient label" : "Withdrawal destination label"}<input value={counterparty} onChange={event => setCounterparty(event.target.value)} maxLength={100} placeholder={operation === "sandbox_send" ? "e.g. Demo supplier payment" : "e.g. Demo business withdrawal"} required/><small>This is a label only. No bank account or external destination is contacted.</small></label>}
      <label>Note (optional)<input value={note} onChange={event => setNote(event.target.value)} maxLength={160} placeholder="Add a transaction note"/></label>
      {error && <p className="business-wallet-feedback error" role="alert">{error}</p>}
      {success && <p className="business-wallet-feedback success" role="status">{success}</p>}
      <button className="business-wallet-submit" type="submit" disabled={busy || !accessToken}>{busy ? "Posting to ledger…" : LABELS[operation]}</button>
    </form>
    <p className="business-wallet-disclaimer">Simulation only — no card is charged, no bank transfer is sent, and no real money is added or withdrawn.</p>
  </section>;
}
