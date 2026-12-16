import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getPersonalWallet, listPaystackBanks, postPersonalWalletOperation } from "./lib/payments-api.js";
import { currencyFractionDigits } from "./lib/currency.js";
import { amountToMinorUnits, completeTransfer, describeLedgerActivity, normalizePaybridgeAccountNumber } from "./lib/transfer-flow.js";
import PersonalWalletPanel from "./PersonalWalletPanel.jsx";
import WalletFlows from "./WalletFlows.jsx";
import { BANKS, BANK_COUNTRIES, BANK_COUNTRY_BY_CODE } from "./data/bank-directory.js";
import {
  Activity, ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Bell, Bolt, Check,
  ChevronRight, CircleHelp, Copy, CreditCard, Eye, EyeOff, Gift, Globe2,
  HandCoins, Headphones, Home, Landmark, LogOut, Menu, Plus, QrCode,
  Receipt, Send, ShieldCheck, Smartphone, Tv, UserRound, Wallet, Wifi, X,
  Zap, Sparkles, CircleDollarSign, History, Settings, BadgeCheck
} from "lucide-react";
import "./personal-home.css";

// Only flows that are actually wired are listed. Airtime, data, TV, electricity and gift cards have
// no provider integration, so they are not offered as tiles.
const SERVICES = [
  { id:"paybridge", title:"To PAYBRIDGE", detail:"Instant internal transfer · sandbox ledger", icon:ArrowLeftRight, tone:"mint" },
  { id:"bank", title:"To other banks", detail:"Paystack sandbox / simulation", icon:Landmark, tone:"blue" }
];

const ACTION_LABELS = { paybridge:"PAYBRIDGE transfer", bank:"Bank transfer" };

const fmt = (amount, currency) => new Intl.NumberFormat(currency === "NGN" ? "en-NG" : "en-US", {
  style:"currency", currency, maximumFractionDigits:2
}).format(amount);

function detectCountry(profile) {
  const saved = String(profile?.country_code || profile?.countryCode || profile?.country || "").toUpperCase();
  if (["NG","NIGERIA"].includes(saved)) return "NG";
  if (["US","USA","UNITED STATES"].includes(saved)) return "US";
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    if (zone === "Africa/Lagos" || zone.startsWith("Africa/")) return "NG";
    if (zone.startsWith("America/")) return "US";
  } catch {}
  const locale = (navigator.language || "").toLowerCase();
  return locale.endsWith("-ng") ? "NG" : "NG";
}

export default function PersonalHome({ user, profile, accessToken, onSignOut }) {
  const [country, setCountry] = useState(() => detectCountry(profile));
  const [currency, setCurrency] = useState(() => detectCountry(profile) === "NG" ? "NGN" : "USD");
  const [activeTab, setActiveTab] = useState("home");
  const [action, setAction] = useState(null);
  const [transferReceipt, setTransferReceipt] = useState(null);
  const [notice, setNotice] = useState("");
  const [ledger, setLedger] = useState([]);
  const [ledgerState, setLedgerState] = useState("loading");
  const [ledgerError, setLedgerError] = useState("");
  const [sending, setSending] = useState(false);
  const payKeyRef = useRef({ signature:"", key:"" });
  const [form, setForm] = useState({ recipient:"", amount:"", bank:"", bankName:"", phone:"", provider:"", plan:"", email:"", message:"" });
  const [bankCountry, setBankCountry] = useState(() => country);
  const [banks, setBanks] = useState([]);
  const [banksLoading, setBanksLoading] = useState(false);
  const [bankSearch, setBankSearch] = useState("");
  const [bankError, setBankError] = useState("");
  const [walletRefreshKey, setWalletRefreshKey] = useState(0);


  const name = user?.user_metadata?.full_name || user?.email?.split("@")[0] || "there";
  const firstName = name.split(/[\s@]/)[0];
  const accountNumber = profile?.account_number || "Not available";

  const serviceItems = SERVICES;
  const bankCurrency = BANK_COUNTRY_BY_CODE[bankCountry]?.currency || "USD";
  const filteredBanks = useMemo(() => {
    const query = bankSearch.trim().toLowerCase();
    return query ? banks.filter(bank => bank.name.toLowerCase().includes(query)) : banks;
  }, [banks, bankSearch]);

  useEffect(() => {
    if (action !== "bank") return undefined;
    if (!["NG","GH","ZA","KE"].includes(bankCountry)) {
      setBanks([]);
      setBanksLoading(false);
      setBankError("");
      return undefined;
    }
    let active = true;
    setBanksLoading(true);
    setBankError("");
    listPaystackBanks(accessToken, bankCountry)
      .then(items => { if (active) setBanks(items); })
      .catch(error => { if (active) { setBanks([]); setBankError(error.message || "Could not load the bank directory."); } })
      .finally(() => { if (active) setBanksLoading(false); });
    return () => { active = false; };
  }, [action, accessToken, bankCountry]);

  const loadLedger = useCallback(async () => {
    if (!accessToken) return;
    setLedgerState(state => state === "ready" ? "ready" : "loading");
    try {
      const data = await getPersonalWallet(accessToken);
      setLedger(Array.isArray(data?.transactions) ? data.transactions : []);
      setLedgerError("");
      setLedgerState("ready");
    } catch (error) {
      setLedgerError(error?.message || "Could not load your activity.");
      setLedgerState("error");
    }
  }, [accessToken]);

  useEffect(() => { loadLedger(); }, [loadLedger, walletRefreshKey]);

  function openAction(id) {
    setForm({ recipient:"", amount:"", bank:"", bankName:"", phone:"", provider:"", plan:"", email:"", message:"" });
    if (id === "bank") { setBankCountry(country); setBankSearch(""); setBankError(""); setBanks([]); }
    setAction(id);
  }

  async function completeDemoAction(e) {
    e.preventDefault();
    if (action !== "paybridge" || sending) return;
    const recipient = normalizePaybridgeAccountNumber(form.recipient);
    if (!recipient) { setNotice("Enter a valid PAYBRIDGE account ID (PB-PER-########## or PB-BIZ-##########)."); return; }
    let amountMinor;
    try { amountMinor = amountToMinorUnits(form.amount, currency); }
    catch (error) { setNotice(error.message.replace(" No balance was changed.", "")); return; }
    // Reuse the same key for an identical retry so a repeated tap can never post twice.
    const signature = [recipient, amountMinor, currency, form.message.trim()].join("|");
    if (payKeyRef.current.signature !== signature) {
      payKeyRef.current = { signature, key:"pbsend_" + crypto.randomUUID().replaceAll("-", "") };
    }
    setSending(true);
    try {
      const result = await postPersonalWalletOperation(accessToken, {
        operation:"internal_transfer", recipientAccountNumber:recipient, amountMinor, currencyCode:currency,
        idempotencyKey:payKeyRef.current.key,
        reference:"PBP-" + payKeyRef.current.key.slice(-16),
        note:form.message.trim().slice(0, 140) || "PAYBRIDGE sandbox transfer"
      });
      if (result?.status !== "posted") throw new Error("The ledger entry was not confirmed. Nothing was recorded.");
      payKeyRef.current = { signature:"", key:"" };
      setAction(null);
      setWalletRefreshKey(value => value + 1);
      setNotice("PAYBRIDGE sandbox transfer posted. The recipient’s account was credited in the same ledger transaction.");
    } catch (error) {
      setNotice(error?.message || "Could not record this transfer. Your balance is unchanged unless it appears in Activity.");
    } finally {
      setSending(false);
    }
  }

  function renderActionForm() {
    if (action === "bank") return null;
    const title = ACTION_LABELS[action] || (action === "add" ? "Add money" : "Personal service");
    return <div className="pb-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setAction(null); }}>
      <section className="pb-modal" role="dialog" aria-modal="true" aria-labelledby="pb-modal-title">
        <div className="pb-modal-top"><div><span className="pb-modal-kicker">PAYBRIDGE SANDBOX</span><h2 id="pb-modal-title">{title}</h2></div><button className="pb-close" onClick={() => setAction(null)} aria-label="Close"><X size={20}/></button></div>
        <p className="pb-modal-intro">Debits your sandbox wallet and records the entry. Both sandbox ledgers update atomically. No real money moves.</p>
        <form onSubmit={completeDemoAction} className="pb-action-form">
          {action === "paybridge" && <>
            <label>Recipient PAYBRIDGE account number<input value={form.recipient} onChange={e=>setForm({...form,recipient:e.target.value.toUpperCase().replace(/\s/g,"")})} maxLength={17} placeholder="PB-PER-1234567890" required/></label>
            <label>Amount ({currency})<input type="number" inputMode="decimal" step="0.01" min="0.01" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} placeholder="e.g. 2500" required/></label>
            <label>Note (optional)<input value={form.message} onChange={e=>setForm({...form,message:e.target.value})} placeholder="What's it for?"/></label>
          </>}
          <div className="pb-demo-warning"><ShieldCheck size={17}/> Sandbox only. The sender and recipient test ledgers are credited/debited atomically. No real money moves.</div>
          <button className="pb-primary-button" type="submit" disabled={sending}>{sending ? "Recording…" : "Record in sandbox ledger"}</button>
        </form>
      </section>
    </div>;
  }

  return <main className="pb-personal-app">
    <header className="pb-topbar">
      <div className="pb-brand-lockup"><span>↙</span><b>PAYBRIDGE</b></div>
      <div className="pb-user-heading"><div className="pb-user-avatar">{firstName.slice(0,1).toUpperCase()}</div><div><span>HI, {firstName.toUpperCase()}</span><small>Welcome to your personal space</small></div></div>
      <div className="pb-top-actions">
      </div>
    </header>

    <div className="pb-country-row">
      <div className="pb-country-select"><Globe2 size={16}/><select aria-label="Country and banking region" value={country} onChange={e=>{setCountry(e.target.value);setCurrency(e.target.value==="NG"?"NGN":"USD");setBankCountry(e.target.value);setBanks([]);setBankError("");setForm(current=>({...current,bank:"",bankName:""}));}}><option value="NG">Nigeria · NGN</option><option value="US">United States · USD</option></select></div>
    </div>

    <PersonalWalletPanel accessToken={accessToken} currency={currency} accountNumber={accountNumber} refreshSignal={walletRefreshKey} onTransferToBanks={()=>openAction("bank")} />

    <section className="pb-promo-strip"><span><Check size={17}/></span><p><b>Your personal account is ready.</b><small>Your personal wallet activity is recorded in your own sandbox ledger.</small></p><button onClick={()=>setActiveTab("activity")}>Activity <ChevronRight size={17}/></button></section>

    {activeTab === "home" && <>
      <section className="pb-section">
        <div className="pb-section-title"><div><h2>Personal tools</h2><p>Sandbox only · no real funds move</p></div></div>
        <div className="pb-service-grid">{serviceItems.map(item=>{const Icon=item.icon;return <button className="pb-service-tile" key={item.id} onClick={()=>openAction(item.id)}><span className={"pb-service-icon "+item.tone}><Icon size={23}/></span><b>{item.title}</b><small>{item.detail}</small></button>;})}</div>
      </section>
      <section className="pb-section pb-secondary-actions">
        <button onClick={()=>setActiveTab("me")}><span className="pb-secondary-icon"><UserRound size={21}/></span><span><b>Account details</b><small>View your personal account ID</small></span><ChevronRight size={18}/></button>
        <button onClick={()=>setActiveTab("activity")}><span className="pb-secondary-icon"><Receipt size={21}/></span><span><b>Transactions</b><small>Your saved ledger history</small></span><ChevronRight size={18}/></button>
      </section>
      <section className="pb-section pb-personal-disclosure"><strong>Personal sandbox</strong><p>Balances and activity come from your own test ledger. Bill payments, airtime and gift cards are not available yet. Bank transfers are Paystack test-mode or clearly marked simulations.</p></section>
    </>}

    {activeTab === "activity" && <section className="pb-section pb-content-panel"><div className="pb-section-title"><div><h2>Transactions</h2><p>Saved in your personal sandbox ledger</p></div><History size={20}/></div>
      {ledgerState === "loading" && <div className="pb-empty-state"><b>Loading your activity…</b></div>}
      {ledgerState === "error" && <div className="pb-empty-state" role="alert"><b>Could not load activity</b><p>{ledgerError}</p><button className="pb-primary-button" onClick={loadLedger}>Try again</button></div>}
      {ledgerState === "ready" && (ledger.length ? ledger.map(item=>{const info=describeLedgerActivity(item);const major=Number(item.amountMinor)/Math.pow(10,currencyFractionDigits(item.currencyCode));return <div className="pb-transaction-row" key={item.id}><span className="pb-transaction-icon">{info.incoming?<ArrowDownLeft size={18}/>:<ArrowUpRight size={18}/>}</span><div><b>{info.label}</b><small>{item.counterparty||item.note||item.reference} · {item.postedAt?new Date(item.postedAt).toLocaleString():"Posted"}</small><em>Posted · sandbox ledger</em></div><strong>{(info.incoming?"+":"−")+fmt(major,item.currencyCode)}</strong></div>;}) : <div className="pb-empty-state"><span><Receipt size={25}/></span><b>No transactions yet</b><p>Wallet funding, transfers and reversals appear here once they are posted to your ledger.</p></div>)}
    </section>}

        {activeTab === "me" && <section className="pb-section pb-content-panel pb-profile-page"><div className="pb-profile-head"><div className="pb-user-avatar large">{firstName.slice(0,1).toUpperCase()}</div><div><h2>{name}</h2><p>{user?.email || "Personal PAYBRIDGE account"}</p></div></div><div className="pb-profile-id"><span>PAYBRIDGE account ID</span><b>{accountNumber}</b><button onClick={()=>{navigator.clipboard?.writeText(accountNumber).then(()=>setNotice("Account ID copied.")).catch(()=>setNotice("Copy isn't available in this browser."));}}>Copy ID <Copy size={15}/></button></div><div className="pb-personal-disclosure"><strong>What is real in this account</strong><p>Real: sign-in, your account ID and a personal test-money ledger saved to the database. Test-mode only: Paystack bank directory and transfer checks. Simulated: bank transfers outside Paystack coverage, PAYBRIDGE account-number sends (sandbox recipient credit is posted to the recipient ledger) and wallet funding. Not available: payment PIN, bill payments, gift cards, notifications and live support.</p></div><button className="pb-profile-row" onClick={onSignOut}><LogOut size={18}/> Sign out <ChevronRight size={18}/></button></section>}

    <nav className="pb-bottom-nav" aria-label="Personal navigation">
      <button type="button" className={activeTab === "home" ? "active" : ""} aria-current={activeTab === "home" ? "page" : undefined} onClick={() => setActiveTab("home")}><Home size={18}/><span>Home</span></button>
      <button type="button" className={activeTab === "activity" ? "active" : ""} aria-current={activeTab === "activity" ? "page" : undefined} onClick={() => setActiveTab("activity")}><Activity size={18}/><span>Activity</span></button>
      <button type="button" className={activeTab === "me" ? "active" : ""} aria-current={activeTab === "me" ? "page" : undefined} onClick={() => setActiveTab("me")}><UserRound size={18}/><span>Me</span></button>
    </nav>

    {action && renderActionForm()}
    <WalletFlows
      accessToken={accessToken}
      action={action === "bank" ? "transfer" : null}
      receipt={transferReceipt}
      requirePin={false}
      providerEnabled={false}
      onClose={()=>setAction(null)}
      onReceiptClose={()=>setTransferReceipt(null)}
      onComplete={async (record, receipt)=>{
        if(receipt?.kind==="transfer"){
          const done=await completeTransfer({record,receipt,postDebit:input=>postPersonalWalletOperation(accessToken,{operation:"sandbox_transfer",...input})});
          receipt=done.receipt;
          setWalletRefreshKey(value=>value+1);
        }
        setTransferReceipt(receipt);
        setAction(null);
      }}
    />
    {notice && <div className="pb-toast" role="status">{notice}<button onClick={()=>setNotice("")} aria-label="Dismiss"><X size={17}/></button></div>}
  </main>;
}
