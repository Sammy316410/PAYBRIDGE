import { useEffect, useMemo, useState } from "react";
import { listPaystackBanks, postPersonalWalletOperation } from "./lib/payments-api.js";
import { currencyFractionDigits } from "./lib/currency.js";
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

const SERVICES = [
  { id:"paybridge", title:"To PAYBRIDGE", detail:"Sandbox transfer", icon:ArrowLeftRight, tone:"mint" },
  { id:"bank", title:"To other banks", detail:"Demo bank transfer", icon:Landmark, tone:"blue" },
  { id:"giftcards", title:"Gift cards", detail:"Demo only · not redeemable", icon:Gift, tone:"violet" },
  { id:"airtime", title:"Airtime", detail:"Sandbox preview", icon:Smartphone, tone:"orange" },
  { id:"data", title:"Data", detail:"Sandbox preview", icon:Wifi, tone:"cyan" },
  { id:"tv", title:"TV", detail:"Sandbox preview", icon:Tv, tone:"pink" },
  { id:"electricity", title:"Electricity", detail:"Sandbox preview", icon:Zap, tone:"yellow" },
  { id:"more", title:"More", detail:"Explore services", icon:Menu, tone:"slate" }
];

const ACTION_LABELS = {
  paybridge:"PAYBRIDGE transfer", bank:"Bank transfer", giftcards:"Gift card",
  airtime:"Airtime", data:"Data", tv:"TV subscription", electricity:"Electricity"
};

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

function shuffleForUser(items, seed) {
  const result = [...items];
  let value = 216_613_626;
  for (const char of String(seed || "guest")) value = Math.imul(value ^ char.charCodeAt(0), 16777619) >>> 0;
  for (let i = result.length - 1; i > 0; i--) {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    const j = value % (i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export default function PersonalHome({ user, profile, accessToken, onSignOut }) {
  const [country, setCountry] = useState(() => detectCountry(profile));
  const [currency, setCurrency] = useState(() => detectCountry(profile) === "NG" ? "NGN" : "USD");
  const [activeTab, setActiveTab] = useState("home");
  const [action, setAction] = useState(null);
  const [transferReceipt, setTransferReceipt] = useState(null);
  const [notice, setNotice] = useState("");
  const [activity, setActivity] = useState([]);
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

  const serviceItems = useMemo(() => {
    const pinned = SERVICES.filter(item => item.id === "paybridge" || item.id === "bank");
    const personalised = shuffleForUser(
      SERVICES.filter(item => !["paybridge", "bank", "more"].includes(item.id)),
      user?.id || user?.email || "guest"
    );
    return [...pinned, ...personalised];
  }, [user?.id, user?.email]);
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

  function openAction(id) {
    if (id === "more") { setNotice("More personal services will appear here as providers are connected."); return; }
    setForm({ recipient:"", amount:"", bank:"", bankName:"", phone:"", provider:"", plan:"", email:"", message:"" });
    if (id === "bank") { setBankCountry(country); setBankSearch(""); setBankError(""); setBanks([]); }
    setAction(id);
  }

  function completeDemoAction(e) {
    e.preventDefault();
    const amount = Number(form.amount);
    if (action !== "airtime" && action !== "data" && action !== "tv" && action !== "electricity" && (!Number.isFinite(amount) || amount <= 0)) {
      setNotice("Enter a valid demo amount.");
      return;
    }
    if (["airtime","data"].includes(action) && !form.phone.trim()) { setNotice("Enter a demo phone number."); return; }
    if (action === "bank" && (!form.bank || !form.recipient.trim())) { setNotice("Choose a bank and enter a demo recipient name."); return; }
    if (action === "paybridge" && !form.recipient.trim()) { setNotice("Enter a PAYBRIDGE username or demo recipient."); return; }
    const record = {
      id:"PB-DEMO-" + Date.now().toString().slice(-7),
      title:ACTION_LABELS[action] || "Personal payment",
      detail:action === "bank" ? `${form.bankName || "Bank"} · ${form.recipient}` : (form.recipient || form.phone || form.provider || form.bank || "Sandbox demo"),
      amount:Number.isFinite(amount) && amount > 0 ? amount : 0,
      currency:action === "bank" ? bankCurrency : currency,
      date:new Date().toLocaleString(),
      status:"Demo only"
    };
    setActivity(items => [record, ...items]);
    setAction(null);
    setNotice("Demo action completed locally. No money was moved and no provider was charged.");
  }

  function renderActionForm() {
    if (action === "bank") return null;
    const title = ACTION_LABELS[action] || (action === "add" ? "Add money" : "Personal service");
    return <div className="pb-modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setAction(null); }}>
      <section className="pb-modal" role="dialog" aria-modal="true" aria-labelledby="pb-modal-title">
        <div className="pb-modal-top"><div><span className="pb-modal-kicker">PAYBRIDGE SANDBOX</span><h2 id="pb-modal-title">{title}</h2></div><button className="pb-close" onClick={() => setAction(null)} aria-label="Close"><X size={20}/></button></div>
        <p className="pb-modal-intro">Try the flow with sample details. This preview does not contact a bank or move money.</p>
        <form onSubmit={completeDemoAction} className="pb-action-form">
          {action === "add" && <>
            <label>Choose a demo funding route<select value={form.provider} onChange={e=>setForm({...form,provider:e.target.value})} required><option value="">Select a method</option><option>Demo bank transfer</option><option>Demo card top-up</option><option>PAYBRIDGE demo voucher</option></select></label>
            <label>Amount ({currency})<input type="number" min="1" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} placeholder="e.g. 5000" required/></label>
          </>}
          {action === "paybridge" && <>
            <label>Recipient PAYBRIDGE username<input value={form.recipient} onChange={e=>setForm({...form,recipient:e.target.value})} placeholder="e.g. alex@example.test" required/></label>
            <label>Amount ({currency})<input type="number" min="1" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} placeholder="e.g. 2500" required/></label>
            <label>Note (optional)<input value={form.message} onChange={e=>setForm({...form,message:e.target.value})} placeholder="What's it for?"/></label>
          </>}
          {action === "bank" && <>
            <label>Bank transfer region<select value={bankCountry} onChange={e=>{setBankCountry(e.target.value);setBanks([]);setBankError("");setBankSearch("");setForm(current=>({...current,bank:"",bankName:"",recipient:"",amount:""}));}}>{BANK_COUNTRIES.map(item=><option key={item.code} value={item.code}>{item.name} · {item.currency}</option>)}</select></label>
            {["NG","GH","ZA","KE"].includes(bankCountry) ? <>
              <label>Search banks<input value={bankSearch} onChange={e=>setBankSearch(e.target.value)} placeholder="Search by bank name"/></label>
              <label>Bank<select value={form.bank} onChange={e=>{const selected=banks.find(bank=>bank.code===e.target.value);setForm(current=>({...current,bank:e.target.value,bankName:selected?.name||""}));}} disabled={banksLoading || filteredBanks.length===0} required><option value="">{banksLoading?"Loading Paystack bank directory…":"Choose a bank"}</option>{filteredBanks.map(bank=><option key={bank.code} value={bank.code}>{bank.name}</option>)}</select></label>
              {banksLoading && <p className="pb-bank-status">Loading the latest available bank directory…</p>}
              {bankError && <p className="pb-bank-error" role="alert">{bankError}</p>}
              {!banksLoading && !bankError && banks.length>0 && <p className="pb-bank-status">{banks.length} active bank entries returned by Paystack for {BANK_COUNTRY_BY_CODE[bankCountry]?.name}.</p>}
              {!banksLoading && !bankError && banks.length===0 && <p className="pb-bank-error">No bank entries were returned for {BANK_COUNTRY_BY_CODE[bankCountry]?.name || "this country"}.</p>}
              <label>Recipient display name<input value={form.recipient} onChange={e=>setForm({...form,recipient:e.target.value})} placeholder="Demo recipient name only" required/></label>
              <label>Amount ({bankCurrency})<input type="number" min="1" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} placeholder="Demo amount" required/></label>
              <p className="pb-bank-status">{BANK_COUNTRY_BY_CODE[bankCountry]?.name} bank directory loaded directly from Paystack. Recipient verification and outgoing transfer execution remain sandbox-only.</p>
            </> : <>
              <label>Search banks<input value={bankSearch} onChange={e=>setBankSearch(e.target.value)} placeholder="Search by bank name"/></label>
              <label>Bank<select value={form.bank} onChange={e=>setForm(current=>({...current,bank:e.target.value,bankName:e.target.value}))} required><option value="">Choose a bank</option>{(BANKS[bankCountry]||[]).filter(name=>!bankSearch.trim()||name.toLowerCase().includes(bankSearch.trim().toLowerCase())).map(name=><option key={name} value={name}>{name}</option>)}</select></label>
              <label>Recipient display name<input value={form.recipient} onChange={e=>setForm({...form,recipient:e.target.value})} placeholder="Fictitious demo recipient name" required/></label>
              <label>Amount ({bankCurrency})<input type="number" min="1" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} placeholder="Demo amount" required/></label>
              <div className="pb-bank-unavailable" role="status"><strong>{BANK_COUNTRY_BY_CODE[bankCountry]?.mode==="preview"?"Country preview only":"Sandbox directory preview"}</strong><p>{["GH","ZA","KE"].includes(bankCountry)?"Paystack offers transfer products in this market, but PAYBRIDGE has not connected its bank lookup, recipient verification or payout execution yet. This screen records a local demo only.":"This is an illustrative bank list. PAYBRIDGE has not connected a supported payout provider for live transfers here. This screen records a local demo only."} No bank is contacted and no funds move.</p></div>
            </>}
          </>}
          {["airtime","data"].includes(action) && <>
            <label>Phone number<input inputMode="tel" value={form.phone} onChange={e=>setForm({...form,phone:e.target.value})} placeholder="Use a test number only" required/></label>
            <label>Network<select value={form.provider} onChange={e=>setForm({...form,provider:e.target.value})} required><option value="">Choose network</option>{(country==="NG"?["MTN","Airtel","Glo","9mobile"]:["AT&T","T-Mobile","Verizon"]).map(v=><option key={v}>{v}</option>)}</select></label>
            {action==="data"&&<label>Data plan<select value={form.plan} onChange={e=>setForm({...form,plan:e.target.value})} required><option value="">Choose a demo plan</option><option>1 GB · Demo</option><option>5 GB · Demo</option><option>10 GB · Demo</option></select></label>}
            {action==="airtime"&&<label>Amount ({currency})<input type="number" min="1" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} required/></label>}
          </>}
          {action === "tv" && <>
            <label>TV provider<select value={form.provider} onChange={e=>setForm({...form,provider:e.target.value})} required><option value="">Choose provider</option>{(country==="NG"?["DStv","GOtv","StarTimes","Showmax"]:["YouTube TV","Hulu + Live TV","Sling TV","DIRECTV"]).map(v=><option key={v}>{v}</option>)}</select></label>
            <label>Smartcard / account reference<input value={form.recipient} onChange={e=>setForm({...form,recipient:e.target.value})} placeholder="Demo reference only" required/></label>
            <label>Package<select value={form.plan} onChange={e=>setForm({...form,plan:e.target.value})} required><option value="">Choose package</option><option>Basic · Demo</option><option>Family · Demo</option><option>Premium · Demo</option></select></label>
          </>}
          {action === "electricity" && <>
            <label>Distribution company<select value={form.provider} onChange={e=>setForm({...form,provider:e.target.value})} required><option value="">Choose provider</option>{(country==="NG"?["IKEDC","EKEDC","Abuja Electricity","Ibadan Electricity","Kano Electricity","Other · Demo"]:["Local utility · Demo","Other · Demo"]).map(v=><option key={v}>{v}</option>)}</select></label>
            <label>Meter reference<input value={form.recipient} onChange={e=>setForm({...form,recipient:e.target.value})} placeholder="Demo meter reference" required/></label>
            <label>Amount ({currency})<input type="number" min="1" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} required/></label>
          </>}
          {action === "giftcards" && <>
            <label>Gift card category<select value={form.provider} onChange={e=>setForm({...form,provider:e.target.value})} required><option value="">Choose category</option><option>Shopping</option><option>Entertainment</option><option>Gaming</option><option>Food & dining</option></select></label>
            <label>Gift card value ({currency})<input type="number" min="1" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} placeholder="e.g. 25" required/></label>
            <label>Recipient email (optional)<input type="email" value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="name@example.test"/></label>
          </>}
          <div className="pb-demo-warning"><ShieldCheck size={17}/> Sandbox simulation only. Do not enter real banking, card or account details.</div>
          <button className="pb-primary-button" type="submit">Continue demo <ChevronRight size={18}/></button>
        </form>
      </section>
    </div>;
  }

  return <main className="pb-personal-app">
    <header className="pb-topbar">
      <div className="pb-brand-lockup"><span>↙</span><b>PAYBRIDGE</b></div>
      <div className="pb-user-heading"><div className="pb-user-avatar">{firstName.slice(0,1).toUpperCase()}</div><div><span>HI, {firstName.toUpperCase()}</span><small>Welcome to your personal space</small></div></div>
      <div className="pb-top-actions">
        <button aria-label="Help and support" onClick={()=>setActiveTab("me")}><Headphones size={22}/><small>HELP</small></button>
        
        <button aria-label="Notifications" onClick={()=>setNotice("You're all caught up. No new notifications.")}><Bell size={22}/></button>
      </div>
    </header>

    <div className="pb-country-row">
      <div className="pb-country-select"><Globe2 size={16}/><select aria-label="Country and banking region" value={country} onChange={e=>{setCountry(e.target.value);setCurrency(e.target.value==="NG"?"NGN":"USD");setBankCountry(e.target.value);setBanks([]);setBankError("");setForm(current=>({...current,bank:"",bankName:""}));}}><option value="NG">Nigeria · NGN</option><option value="US">United States · USD</option></select></div>
    </div>

    <PersonalWalletPanel accessToken={accessToken} currency={currency} accountNumber={accountNumber} refreshSignal={walletRefreshKey} onTransferToBanks={()=>openAction("bank")} />

    <section className="pb-promo-strip"><span><Check size={17}/></span><p><b>Your personal account is ready.</b><small>Your personal wallet activity is recorded in your own sandbox ledger.</small></p><button onClick={()=>setActiveTab("activity")}>Activity <ChevronRight size={17}/></button></section>

    {activeTab === "home" && <>
      <section className="pb-section">
        <div className="pb-section-title"><div><h2>Personal tools</h2><p>Sandbox previews · no real funds move</p></div></div>
        <div className="pb-service-grid">{serviceItems.map(item=>{const Icon=item.icon;return <button className="pb-service-tile" key={item.id} onClick={()=>openAction(item.id)}><span className={"pb-service-icon "+item.tone}><Icon size={23}/></span><b>{item.title}</b><small>{item.detail}</small></button>;})}</div>
      </section>
      <section className="pb-section pb-secondary-actions">
        <button onClick={()=>setActiveTab("me")}><span className="pb-secondary-icon"><UserRound size={21}/></span><span><b>Account details</b><small>View your personal account ID</small></span><ChevronRight size={18}/></button>
        <button onClick={()=>setActiveTab("activity")}><span className="pb-secondary-icon"><Receipt size={21}/></span><span><b>Transactions</b><small>View your personal activity</small></span><ChevronRight size={18}/></button>
      </section>
      <section className="pb-section pb-personal-disclosure"><strong>Personal sandbox preview</strong><p>Try the available flows with sample details only. No real money moves, and no bank, utility or gift-card provider is charged.</p></section>
    </>}

    {activeTab === "activity" && <section className="pb-section pb-content-panel"><div className="pb-section-title"><div><h2>Transactions</h2><p>Your personal payment activity</p></div><History size={20}/></div>{activity.length ? activity.map(item=><div className="pb-transaction-row" key={item.id}><span className="pb-transaction-icon"><ArrowUpRight size={18}/></span><div><b>{item.title}</b><small>{item.detail} · {item.date}</small><em>{item.status}</em></div><strong>{item.amount?fmt(item.amount,item.currency):"—"}</strong></div>) : <div className="pb-empty-state"><span><Receipt size={25}/></span><b>No transactions yet</b><p>When you try a sandbox action, its demo receipt will appear here.</p></div>}</section>}

        {activeTab === "me" && <section className="pb-section pb-content-panel pb-profile-page"><div className="pb-profile-head"><div className="pb-user-avatar large">{firstName.slice(0,1).toUpperCase()}</div><div><h2>{name}</h2><p>{user?.email || "Personal PAYBRIDGE account"}</p></div></div><div className="pb-profile-id"><span>PAYBRIDGE account ID</span><b>{accountNumber}</b><button onClick={()=>{navigator.clipboard?.writeText(accountNumber).then(()=>setNotice("Account ID copied.")).catch(()=>setNotice("Copy isn't available in this browser."));}}>Copy ID <Copy size={15}/></button></div><button className="pb-profile-row" onClick={()=>setNotice("Your account security settings are managed by secure sign-in.")}><ShieldCheck size={18}/> Security & privacy <ChevronRight size={18}/></button><button className="pb-profile-row" onClick={()=>setNotice("Help centre is being prepared.")}><CircleHelp size={18}/> Help & support <ChevronRight size={18}/></button><button className="pb-profile-row" onClick={onSignOut}><LogOut size={18}/> Sign out <ChevronRight size={18}/></button></section>}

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
      onClose={()=>setAction(null)}
      onReceiptClose={()=>setTransferReceipt(null)}
      onComplete={async (record, receipt)=>{
        if(receipt?.kind==="transfer"){
          if(receipt.provider==="paystack" && !["success","processed","completed"].includes(String(record.status||"").toLowerCase())){
            const providerState=String(record.status||"unknown").toLowerCase();
            const failed=["failed","rejected","cancelled"].includes(providerState);
            record={...record,status:failed?"failed":"pending"};
            receipt={...receipt,status:record.status,walletDebited:false,walletDebitStatus:"not_debited"};
            setActivity(items=>[{id:record.id,title:"Bank transfer",detail:record.destination||record.customer,amount:Number(record.amount)||0,currency:record.currencyCode||"NGN",date:new Date().toLocaleString(),status:failed?"Transfer failed":"Transfer pending"},...items]);
            setTransferReceipt(receipt);setAction(null);return;
          }
          const currencyCode=String(record.currencyCode||"NGN").toUpperCase();
          if(!["NGN","USD"].includes(currencyCode)){
            throw new Error("Your personal sandbox wallet currently supports NGN and USD debits only. No balance was changed.");
          }
          const raw=String(record.amount||"").trim();
          if(!/^\\d+(\\.\\d+)?$/.test(raw)) throw new Error("The transfer amount is invalid. No balance was changed.");
          const digits=currencyFractionDigits(currencyCode);
          const [whole,fraction=""]=raw.split(".");
          if(fraction.length>digits) throw new Error("The amount has too many decimal places. No balance was changed.");
          const amountMinor=(BigInt(whole)*(10n**BigInt(digits))+BigInt((fraction+"0".repeat(digits)).slice(0,digits)||"0")).toString();
          const debit=await postPersonalWalletOperation(accessToken,{
            operation:"sandbox_transfer",amountMinor,currencyCode,
            idempotencyKey:"pbtransfer_"+crypto.randomUUID().replaceAll("-",""),
            reference:"PBTR"+crypto.randomUUID().replaceAll("-","").slice(0,18).toUpperCase(),
            counterparty:[record.customer,record.destination,receipt.country?BANK_COUNTRY_BY_CODE[receipt.country]?.name: ""].filter(Boolean).join(" · ").slice(0,100),
            note:record.note||"Sandbox bank transfer"
          });
          if(debit?.status!=="posted") throw new Error("The wallet debit was not confirmed. No successful transfer receipt was created.");
          setWalletRefreshKey(value=>value+1);
          record={...record,status:"success",walletDebitStatus:"posted",reference:debit.reference||record.reference};
          receipt={...receipt,status:"success",walletDebited:true,walletDebitStatus:"posted",reference:record.reference};
        }
        setActivity(items=>[{
          id:record.id,
          title:receipt?.kind==="transfer"?"Bank transfer":"Payment activity",
          detail:record.destination || record.customer || "Sandbox bank transfer",
          amount:Number(record.amount)||0,
          currency:record.currencyCode || "NGN",
          date:new Date().toLocaleString(),
          status:receipt?.kind==="transfer"?"Transfer successful":"Demo only"
        },...items]);
        setTransferReceipt(receipt);
        setAction(null);
      }}
    />
    {notice && <div className="pb-toast" role="status">{notice}<button onClick={()=>setNotice("")} aria-label="Dismiss"><X size={17}/></button></div>}
  </main>;
}
