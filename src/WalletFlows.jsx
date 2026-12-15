import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronDown, Gift, Search, ShieldCheck, X, Globe2, Landmark, Send, UserRound, RefreshCw } from "lucide-react";
import "./wallet-flows.css";
import { BANKS, BANK_COUNTRIES, BANK_COUNTRY_BY_CODE } from "./data/bank-directory.js";
import { listPaystackBanks, resolvePaystackSandboxRecipient, createPaystackSandboxTransfer, verifyPaystackSandboxTransfer } from "./lib/payments-api.js";
import { describeTransferOutcome, transferNeedsSettlement } from "./lib/transfer-flow.js";

const giftCards = [
  {name:"YouTube",category:"Entertainment",tone:"neutral",mark:"DIGITAL GIFT"},
  {name:"Spotify",category:"Music",tone:"neutral",mark:"DIGITAL GIFT"},
  {name:"PlayStation",category:"Gaming",tone:"neutral",mark:"DIGITAL GIFT"},
  {name:"Netflix",category:"Entertainment",tone:"neutral",mark:"DIGITAL GIFT"},
  {name:"Xbox",category:"Gaming",tone:"neutral",mark:"DIGITAL GIFT"},
  {name:"Amazon",category:"Shopping",tone:"neutral",mark:"DIGITAL GIFT"},
  {name:"Apple Music",category:"Music",tone:"neutral",mark:"DIGITAL GIFT"},
  {name:"Twitch",category:"Entertainment",tone:"neutral",mark:"DIGITAL GIFT"},
  {name:"Deliveroo",category:"Food",tone:"neutral",mark:"DIGITAL GIFT"},
  {name:"Hulu",category:"Entertainment",tone:"neutral",mark:"DIGITAL GIFT"},
  {name:"Apple TV",category:"Entertainment",tone:"neutral",mark:"DIGITAL GIFT"},
  {name:"Deezer",category:"Music",tone:"neutral",mark:"DIGITAL GIFT"},
  {name:"Minecraft",category:"Gaming",tone:"neutral",mark:"DIGITAL GIFT"},
  {name:"Tidal",category:"Music",tone:"neutral",mark:"DIGITAL GIFT"},
  {name:"Steam",category:"Gaming",tone:"neutral",mark:"DIGITAL GIFT"},
  {name:"Uber Eats",category:"Food",tone:"neutral",mark:"DIGITAL GIFT"}
];
const categories = ["All categories","Entertainment","Music","Gaming","Shopping","Food"];
const DEMO_PGAN = "5556443877";
const DEMO_RECIPIENT = { name:"PAYBRIDGE Demo Recipient", country:"Nigeria", currency:"NGN" };
const money = (value,currency) => new Intl.NumberFormat("en-US",{style:"currency",currency,maximumFractionDigits:2}).format(Number(value)||0);

export default function WalletFlows({action,onClose,onComplete,receipt,onReceiptClose,pinConfigured=false,verifyDemoPin=()=>false,accessToken,requirePin=true,providerEnabled=true}) {
  const [step,setStep] = useState(0);
  const [route,setRoute] = useState("");
  const [country,setCountry] = useState("NG");
  const [transfer,setTransfer] = useState({recipient:"",account:"",bank:"",routing:"",amount:"",currency:"NGN",note:""});
  const [resolved,setResolved] = useState(null);
  const [banks,setBanks] = useState([]);
  const [banksLoading,setBanksLoading] = useState(false);
  const [banksError,setBanksError] = useState("");
  const [recipientChecking,setRecipientChecking] = useState(false);
  const [transferSubmitting,setTransferSubmitting] = useState(false);
  const [transferRequestKey,setTransferRequestKey] = useState(()=> "pbx-"+crypto.randomUUID());
  const [receiptStatus,setReceiptStatus] = useState("");
  const [receiptOutcome,setReceiptOutcome] = useState(null);
  const [receiptChecking,setReceiptChecking] = useState(false);
  const [receiptCheckError,setReceiptCheckError] = useState("");
  const [bankSearch,setBankSearch] = useState("");
  const [gift,setGift] = useState({brand:null,value:"25",currency:"USD",recipient:"",email:"",message:""});
  const [category,setCategory] = useState("All categories");
  const [search,setSearch] = useState("");
  const [sort,setSort] = useState("Popular");
  const [language,setLanguage] = useState("EN");
  const [error,setError] = useState("");
  const [pinEntry,setPinEntry] = useState("");
  const [pinError,setPinError] = useState("");
  const [pendingKind,setPendingKind] = useState("");
  const [pinStep,setPinStep] = useState(false);
  const visibleCards = useMemo(()=>giftCards.filter(card=>(category==="All categories"||card.category===category)&&card.name.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>sort==="A–Z"?a.name.localeCompare(b.name):0),[category,search,sort]);
  useEffect(()=>{setReceiptStatus(receipt?.providerStatus||receipt?.status||"");setReceiptOutcome(null);setReceiptCheckError("");},[receipt]);
  useEffect(()=>{
    if(action!=="transfer" || route!=="bank" || !["NG","GH","ZA","KE"].includes(country)) return;
    let active=true;
    setBanksLoading(true); setBanksError(""); setBanks([]);
    listPaystackBanks(accessToken,country).then(items=>{if(active)setBanks(items);}).catch(error=>{if(active)setBanksError(error.message||"Could not load Paystack bank directory.");}).finally(()=>{if(active)setBanksLoading(false);});
    return ()=>{active=false;};
  },[action,route,country,accessToken]);
  const providerMarket=["NG","GH","ZA","KE"].includes(country);
  const visibleBanks=useMemo(()=>{
    const directory=(BANKS[country]||[]).map(name=>({code:name,name}));
    const combined=[...banks,...directory];
    const seen=new Set();
    const source=combined.filter(bank=>{
      const key=String(bank.name||"").trim().toLowerCase();
      if(!key||seen.has(key))return false;
      seen.add(key);
      return true;
    });
    const q=bankSearch.trim().toLowerCase();
    return q?source.filter(bank=>bank.name.toLowerCase().includes(q)):source;
  },[banks,country,bankSearch]);
  if (!action && !receipt) return null;

  function selectCountry(value) {
    setCountry(value);
    setTransfer(prev=>({...prev,bank:"",account:"",routing:"",recipient:"",currency:BANK_COUNTRY_BY_CODE[value]?.currency||"USD"}));
    setResolved(null); setError(""); setBankSearch(""); setBanks([]); setBanksError("");
  }
  async function lookupRecipient() {
    setError("");
    if(route==="paybridge") {
      if(!/^\d{10}$/.test(transfer.account)) { setError("Enter the 10-digit sample number shown below. This is a demo lookup only."); setResolved(null); return; }
      if(transfer.account!==DEMO_PGAN) { setError("This demo only recognises the fixed sample recipient shown below. No live account lookup is available."); setResolved(null); return; }
      setResolved({...DEMO_RECIPIENT,account:transfer.account,verified:true});
      return;
    }
    if(!transfer.bank || !/^\d{6,17}$/.test(transfer.account)) {
      setError("Choose a destination bank and enter a valid sample account number.");
      setResolved(null);
      return;
    }
    if(!providerEnabled || country!=="NG" || transfer.bank!=="057" || transfer.account!=="1000000001") {
      const selectedBank=visibleBanks.find(bank=>bank.code===transfer.bank);
      setResolved({
        name:"PAYBRIDGE Sandbox Recipient",
        bank:selectedBank?.name || "Selected bank",
        country:BANK_COUNTRY_BY_CODE[country]?.name || country,
        account:transfer.account,
        verified:false,
        demoLookup:true,
        environment:"sandbox"
      });
      setTransferRequestKey("pbx-"+crypto.randomUUID());
      setError("");
      return;
    }
    setRecipientChecking(true);
    try {
      const result=await resolvePaystackSandboxRecipient(accessToken,{countryCode:"NG",currencyCode:"NGN",bankCode:"057",accountNumber:"1000000001"});
      if(!result?.verified || !result?.accountName) throw new Error("Paystack did not verify the sandbox test recipient.");
      setResolved({name:result.accountName,bank:result.bankName||"Zenith Bank",country:"Nigeria",account:result.accountNumber,verified:true,provider:"paystack",environment:"sandbox"});
      setTransferRequestKey("pbx-"+crypto.randomUUID());
    } catch(error) {
      setResolved(null);
      setError(error.message||"Paystack sandbox recipient verification failed.");
    } finally { setRecipientChecking(false); }
  }
  async function checkSandboxTransferStatus() {
    if(!receipt?.idempotencyKey) return;
    setReceiptChecking(true); setReceiptCheckError("");
    try {
      const result=await verifyPaystackSandboxTransfer(accessToken,{
        countryCode:"NG",currencyCode:"NGN",bankCode:"057",accountNumber:"1000000001",
        idempotencyKey:receipt.idempotencyKey
      });
      setReceiptStatus(String(result.status||"unknown").toLowerCase());
      setReceiptOutcome({status:String(result.status||"unknown").toLowerCase(),walletDebit:result.walletDebit||receipt.walletDebit});
    } catch(error) { setReceiptCheckError(error.message||"Could not retrieve the Paystack sandbox transfer status."); }
    finally { setReceiptChecking(false); }
  }
  function requestPin(kind) { if (!requirePin) { setError(""); void finish(kind); return; } if (!pinConfigured) { setError("Set up a six-digit demo payment PIN in Identity & Security before checkout."); return; } setError(""); setPendingKind(kind); setPinEntry(""); setPinError(""); setPinStep(true); }
  async function confirmPin() {
    if (!/^\d{6}$/.test(pinEntry)) { setPinError("Enter your six-digit demo PIN."); return; }
    if (!pinConfigured || !verifyDemoPin(pinEntry)) { setPinError("That PIN is incorrect. Try again."); setPinEntry(""); return; }
    const kind=pendingKind; setPinStep(false); setPendingKind(""); setPinEntry(""); setPinError("");
    await finish(kind);
  }
  async function finish(kind) {
    if(kind==="transfer"){
      const amount=Number(transfer.amount);
      if(!resolved || !Number.isFinite(amount)||amount<=0){setError("Resolve the recipient and enter a valid amount.");return;}
      if(route==="bank" && resolved.provider==="paystack"){
        setTransferSubmitting(true);
        try {
          const result=await createPaystackSandboxTransfer(accessToken,{
            countryCode:"NG",currencyCode:"NGN",bankCode:"057",accountNumber:"1000000001",
            amount:String(transfer.amount),idempotencyKey:transferRequestKey
          });
          const id="PB-"+Date.now().toString(36).toUpperCase();
          const providerStatus=String(result.status||"unknown").toLowerCase();
          const walletDebit=String(result.walletDebit||"not_debited");
          const record={
            id,reference:result.reference||transferRequestKey,customer:resolved.name,email:"",
            amount,currencyCode:"NGN",asset:"NGN",amountMinor:Number(result.amount||0),
            network:"Paystack sandbox · NGN",status:providerStatus,created:"Just now",
            tx:result.providerTransferCode||result.reference||transferRequestKey,
            note:transfer.note||"Paystack sandbox transfer test",actionType:"transfer",
            destination:"Zenith Bank · 1000000001",lastCheck:"Paystack sandbox provider status: "+providerStatus,
            provider:"paystack",providerStatus,walletDebit,environment:"sandbox",idempotencyKey:transferRequestKey
          };
          try { await onComplete(record,{...record,kind:"transfer",recipientDetail:record.destination,route,country,provider:"paystack",walletDebit,environment:"sandbox",idempotencyKey:transferRequestKey}); }
          catch(error) { setError(error.message||"The transfer could not be completed."); }
        } catch(error) {
          if(/balance is too low/i.test(String(error.message||""))) setTransferRequestKey("pbx-"+crypto.randomUUID());
          setError(error.message||"Paystack sandbox transfer failed. If the provider response was uncertain, use the same request again; PAYBRIDGE will not send it twice.");
        } finally { setTransferSubmitting(false); }
        return;
      }
      const id="PB-"+Date.now().toString(36).toUpperCase();
      const reference=id+"-"+Math.random().toString(36).slice(2,6).toUpperCase();
      const destination="PAYBRIDGE · "+transfer.account;
      const record={id,reference,customer:resolved.name,email:"",amount,currencyCode:transfer.currency,asset:transfer.currency,network:"PAYBRIDGE global demo",status:"pending",created:"Just now",tx:"DEMO-"+reference.slice(-6),note:transfer.note||"Sandbox transfer simulation",actionType:"transfer",destination,lastCheck:"Simulation only — no funds moved",idempotencyKey:transferRequestKey};
      try { await onComplete(record,{...record,kind:"transfer",recipientDetail:destination,route,country}); }
      catch(error) { setError(error.message||"The transfer could not be completed."); }
    } else {
      const id="PB-"+Date.now().toString(36).toUpperCase();
      const reference=id+"-"+Math.random().toString(36).slice(2,6).toUpperCase();
      const amount=Number(gift.value);
      if(!gift.brand||!gift.recipient.trim()||!gift.email.trim()||!Number.isFinite(amount)||amount<=0){setError("Choose a gift card and complete the recipient details.");return;}
      const record={id,reference,customer:gift.recipient.trim(),email:gift.email.trim(),amount,currencyCode:gift.currency,asset:gift.currency,network:"PAYBRIDGE demo gift card",status:"pending",created:"Just now",tx:"GIFT-"+reference.slice(-6),note:gift.brand.name+" · "+gift.message,actionType:"gift",destination:"Demo gift card catalogue",lastCheck:"Demo order only — not redeemable"};
      onComplete(record,{...record,kind:"gift",category:gift.brand.name});
    }
  }

  if (!action && receipt) {
    const view={...receipt,status:receiptOutcome?.status??receipt.status,walletDebit:receiptOutcome?.walletDebit??receipt.walletDebit};
    const outcome=describeTransferOutcome(view);
    const canCheck=transferNeedsSettlement(view);
    const StatusIcon=outcome.tone==="failed"?X:(outcome.tone==="pending"||outcome.tone==="review")?RefreshCw:CheckCircle2;
    const routeLabel=view.kind==="gift"?"Gift-card preview":view.route==="paybridge"?"PAYBRIDGE sample recipient (simulated)":view.provider==="paystack"?"Paystack sandbox · Nigeria test recipient":"Simulated bank transfer";
    const statusLabel=view.provider==="paystack"?(receiptStatus&&!receiptOutcome?receiptStatus:String(view.status||"unknown")):"Recorded (simulated)";
    const footnote=view.kind==="gift"?"No redeemable gift-card code was issued and no supplier was charged.":view.provider==="paystack"?"Provider test mode. No real funds moved.":"Sandbox ledger only. No external transfer was made.";
    return <div className="pb-flow-backdrop"><section className="pb-flow pb-receipt-flow">
      <div className="pb-receipt-icon"><StatusIcon size={34}/></div>
      <span className="pb-kicker">PAYBRIDGE · SANDBOX RECEIPT</span>
      <h2>{outcome.title}</h2>
      <p className="pb-receipt-subtitle">{outcome.subtitle}</p>
      <div className="pb-receipt-total">{money(view.amount,view.currencyCode||"USD")}</div>
      <div className="pb-review-rows">
        <div><span>Reference</span><b>{view.reference}</b></div>
        <div><span>Recipient</span><b>{view.customer}</b></div>
        <div><span>Route</span><b>{routeLabel}</b></div>
        {view.kind==="transfer"&&<div><span>Transfer status</span><b>{statusLabel}</b></div>}
        {view.kind==="transfer"&&<div><span>Wallet</span><b>{outcome.wallet}</b></div>}
      </div>
      <div className="pb-provider-note"><ShieldCheck size={15}/> {footnote}</div>
      {canCheck&&<><button className="pb-secondary-action" disabled={receiptChecking} onClick={checkSandboxTransferStatus}>{receiptChecking?"Checking Paystack…":"Check status and settle"}</button>{receiptCheckError&&<p className="pb-flow-error">{receiptCheckError}</p>}</>}
      <button className="pb-primary" onClick={onReceiptClose}>Return to PAYBRIDGE</button>
      <p className="pb-receipt-ref">Reference: {view.reference}</p>
    </section></div>;
  }

  return <><div className="pb-flow-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
    <section className={"pb-flow "+(action==="gift"?"pb-gift-flow":"pb-transfer-flow")}>
      <header className="pb-flow-header">
        <button className="pb-back" onClick={()=>{if(action==="gift"){onClose();return;} if(step===2)setStep(1);else if(step===1){setStep(0);setResolved(null);setError("");}else onClose();}} aria-label="Back"><ArrowLeft size={18}/></button>
        <div><span className="pb-kicker">{action==="gift"?"PAYBRIDGE GIFT STUDIO":"PAYBRIDGE · SEND MONEY"}</span><h2>{action==="gift"?"All our gift cards":step===0?"Choose transfer route":step===1?"Recipient details":"Review transfer"}</h2></div>
        <button className="pb-close" onClick={onClose} aria-label="Close"><X size={18}/></button>
      </header>

      {action==="gift" ? <>
        {!gift.brand ? <>
          <div className="pb-gift-toolbar">
            <label className="pb-select"><span>Category</span><select value={category} onChange={e=>setCategory(e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select><ChevronDown size={13}/></label>
            <label className="pb-gift-search"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search gift cards (Amazon, Netflix, Spotify...)"/></label>
            <label className="pb-select pb-language"><select value={language} onChange={e=>setLanguage(e.target.value)}><option>EN</option><option>FR</option><option>ES</option></select></label>
            <label className="pb-select pb-sort"><span>Sort by</span><select value={sort} onChange={e=>setSort(e.target.value)}><option>Popular</option><option>A–Z</option></select></label>
          </div>
          <div className="pb-gift-grid">{visibleCards.map(card=><button key={card.name} className={"pb-gift-card "+card.tone} onClick={()=>{setGift({...gift,brand:card});setError("");}}>
            <span className="pb-card-brand">{card.name}</span><strong>{card.mark}</strong><small>{card.category}</small>
          </button>)}</div>
          <div className="pb-provider-note"><ShieldCheck size={15}/> Demo catalogue preview. Live availability, denominations and checkout prices require a connected gift-card supplier.</div>
        </>: <>
          <button className="pb-selected-brand" onClick={()=>setGift({...gift,brand:null})}><span className={"pb-brand-chip "+gift.brand.tone}>{gift.brand.mark}</span><span><b>{gift.brand.name}</b><small>{gift.brand.category} gift card</small></span><span className="pb-change-brand">Change</span></button>
          <div className="pb-gift-purchase">
            <h3>Choose your gift value</h3><div className="pb-values">{["10","25","50","100"].map(v=><button key={v} className={gift.value===v?"selected":""} onClick={()=>setGift({...gift,value:v})}>{money(v,gift.currency)}</button>)}</div>
            <label>Currency<select value={gift.currency} onChange={e=>setGift({...gift,currency:e.target.value})}><option>USD</option><option>NGN</option><option>EUR</option><option>GBP</option></select></label>
            <label>Recipient name<input value={gift.recipient} onChange={e=>setGift({...gift,recipient:e.target.value})} placeholder="Who is this for?"/></label>
            <label>Recipient email<input type="email" value={gift.email} onChange={e=>setGift({...gift,email:e.target.value})} placeholder="recipient@example.com"/></label>
            <label>Gift message <small>OPTIONAL</small><input value={gift.message} onChange={e=>setGift({...gift,message:e.target.value})} placeholder="A little something for you"/></label>
            <div className="pb-provider-note"><Gift size={15}/> Demo order only. No redeemable code is issued and no live supplier price has been quoted.</div>
            {error&&<p className="pb-flow-error">{error}</p>}
            <button className="pb-primary pb-gift-submit" onClick={()=>requestPin("gift")}>Create demo gift order <ArrowRight size={16}/></button>
          </div>
        </>}
      </> : <>
        <div className="pb-stepper"><span className={step>=0?"active":""}>01 <small>Route</small></span><i/><span className={step>=1?"active":""}>02 <small>Recipient</small></span><i/><span className={step>=2?"active":""}>03 <small>Review</small></span></div>
        {step===0 ? <div className="pb-route-grid">
          <button className="pb-route-card" onClick={()=>{setRoute("paybridge");setStep(1);setResolved(null);setError("");}}><span className="pb-route-icon"><Globe2 size={24}/></span><b>PAYBRIDGE demo transfer</b><small>Try the fixed sample recipient. Live account lookup and internal transfers are not connected.</small><em>Simulation · debits your sandbox wallet only</em><ArrowRight size={17}/></button>
          <button className="pb-route-card" onClick={()=>{setRoute("bank");setStep(1);setResolved(null);setError("");}}><span className="pb-route-icon"><Landmark size={24}/></span><b>To Other Banks</b><small>Send to a bank in the recipient's country. Local routes only.</small><em>Nigeria · Ghana · South Africa · Kenya · UK · US · Demo</em><ArrowRight size={17}/></button>
          <div className="pb-provider-note"><ShieldCheck size={15}/> Live Paystack bank directories are available for Nigeria, Ghana, Kenya and South Africa. Payout execution remains sandbox-only; UK and US are preview directories.</div>
        </div> : step===1 ? <div className="pb-transfer-entry">
          {route==="paybridge" ? <>
            <div className="pb-route-summary"><Globe2 size={18}/><span><b>PAYBRIDGE demo recipient</b><small>Fixed sample lookup · Not a live account number</small></span></div>
            <label className="pb-field-label">Demo recipient number<input inputMode="numeric" maxLength={10} value={transfer.account} onChange={e=>{setTransfer({...transfer,account:e.target.value.replace(/\D/g,"").slice(0,10)});setResolved(null);}} placeholder="Enter sample number"/></label>
            <div className="pb-demo-hint">Demo sample: <b>{DEMO_PGAN}</b> · Fixed test value only. No real account lookup is performed.</div>
            <button className="pb-secondary-action" onClick={lookupRecipient}><Search size={15}/> Try demo recipient</button>
          </> : <>
            <div className="pb-route-summary"><Landmark size={18}/><span><b>PAYBRIDGE to local bank</b><small>Domestic transfer simulation only</small></span></div>
            <label className="pb-field-label">Recipient bank country<select value={country} onChange={e=>selectCountry(e.target.value)}>{BANK_COUNTRIES.map(item=><option key={item.code} value={item.code}>{item.name} · {item.currency}</option>)}</select></label>
            <label className="pb-field-label">Search banks<input value={bankSearch} onChange={e=>setBankSearch(e.target.value)} placeholder="Search bank directory"/></label>
            <label className="pb-field-label">Select bank<select value={transfer.bank} onChange={e=>{setTransfer({...transfer,bank:e.target.value});setResolved(null);setTransferRequestKey("pbx-"+crypto.randomUUID());}} disabled={banksLoading&&visibleBanks.length===0}><option value="">{banksLoading?"Loading live Paystack directory…":"Choose a bank"}</option>{visibleBanks.map(bank=><option key={bank.code} value={bank.code}>{bank.name}</option>)}</select></label>
            <label className="pb-field-label">Bank account number<input inputMode="numeric" value={transfer.account} onChange={e=>{setTransfer({...transfer,account:e.target.value.replace(/\D/g,"").slice(0,17)});setResolved(null);}} placeholder="Enter sandbox test account number"/><small>Paystack sandbox fixture: Zenith Bank · 057 · account 1000000001.</small></label>
            {country==="US"&&<label className="pb-field-label">ABA routing number (demo)<input inputMode="numeric" maxLength={9} value={transfer.routing} onChange={e=>{setTransfer({...transfer,routing:e.target.value.replace(/\D/g,"").slice(0,9)});setResolved(null);}} placeholder="9 digits"/></label>}
            <button className="pb-secondary-action" onClick={lookupRecipient} disabled={recipientChecking}>{recipientChecking?"Verifying with Paystack…":<><Search size={15}/> Verify sandbox recipient</>}</button>
            {providerMarket ? <div className="pb-demo-hint">{banksLoading?"Loading bank directory…":banksError?`Showing PAYBRIDGE country bank directory because the provider directory is unavailable. ${banksError}`:`${visibleBanks.length} banks available in the ${BANK_COUNTRY_BY_CODE[country]?.name||country} directory. Provider-backed sandbox testing remains limited to the fixed Nigerian Zenith fixture.`}</div> : <div className="pb-demo-hint">{visibleBanks.length} banks listed for {BANK_COUNTRY_BY_CODE[country]?.name||country}. Directory preview only; no live payout connection is enabled for this market.</div>}
          </>}
          {resolved&&<div className="pb-recipient-confirm"><span><CheckCircle2 size={18}/></span><div><b>{resolved.name}</b><small>{route==="paybridge"?"PAYBRIDGE Global Account · ":resolved.demoLookup?"Simulated recipient preview · ":""}{resolved.bank?resolved.bank+" · ":""}{resolved.country}</small></div><em>{resolved.demoLookup?"Simulated":"Sandbox match"}</em></div>}
          {resolved&&<>
            <label className="pb-field-label">Amount to send<div className="pb-amount-control"><input type="number" min="0.01" step="0.01" value={transfer.amount} onChange={e=>{setTransfer({...transfer,amount:e.target.value});setTransferRequestKey("pbx-"+crypto.randomUUID());}} placeholder="0.00"/><select value={transfer.currency} onChange={e=>setTransfer({...transfer,currency:e.target.value})} disabled={route==="bank"}>{route==="paybridge"?<><option value="NGN">NGN</option><option value="USD">USD</option><option value="GHS">GHS</option></>:<option value={BANK_COUNTRY_BY_CODE[country]?.currency||"USD"}>{BANK_COUNTRY_BY_CODE[country]?.currency||"USD"}</option>}</select></div></label>
            <label className="pb-field-label">Transfer note <small>OPTIONAL</small><input value={transfer.note} onChange={e=>setTransfer({...transfer,note:e.target.value})} placeholder="What's it for?"/></label>
            <button className="pb-primary" onClick={()=>{if(Number(transfer.amount)<=0){setError("Enter an amount greater than zero.");return;}if(route==="bank"&&resolved?.provider==="paystack"&&(country!=="NG"||Number(transfer.amount)<100||Number(transfer.amount)>1000)){setError("Paystack sandbox transfers are limited to NGN 100–1,000 on the Nigeria test fixture.");return;}setError("");setStep(2);}}>Review transfer <ArrowRight size={16}/></button>
          </>}
          {error&&<p className="pb-flow-error">{error}</p>}
        </div> : <div className="pb-transfer-review">
          <div className="pb-review-title"><span className="pb-avatar">{(resolved?.name||"?").slice(0,1).toUpperCase()}</span><div><b>{resolved?.name}</b><small>{route==="paybridge"?"Global PAYBRIDGE account · "+transfer.account:transfer.bank+" · "+transfer.account}</small></div><span className="pb-to">RECIPIENT</span></div>
          <div className="pb-review-rows"><div><span>Transfer route</span><b>{route==="paybridge"?"PAYBRIDGE to PAYBRIDGE":"PAYBRIDGE to local bank"}</b></div><div><span>Destination</span><b>{resolved?.country}</b></div><div><span>Amount</span><b>{money(transfer.amount,transfer.currency)}</b></div><div><span>Demo fee</span><b>{money(0,transfer.currency)}</b></div><div className="total"><span>Total</span><b>{money(transfer.amount,transfer.currency)}</b></div></div>
          {transfer.note&&<p className="pb-review-note">Note: {transfer.note}</p>}
          {route==="bank" && resolved?.provider==="paystack" ? <div className="pb-provider-note"><ShieldCheck size={15}/> Paystack test mode only. Official Zenith Bank test account; no real funds move. Your sandbox wallet is debited first and automatically reversed if the transfer fails. Amount must be NGN 100–1,000.</div> : <div className="pb-provider-note"><ShieldCheck size={15}/> Simulated recipient — the account name has not been verified by any bank. Confirming debits your sandbox wallet and records a simulated transfer. No bank is contacted and no external transfer is sent.</div>}
          {error&&<p className="pb-flow-error">{error}</p>}
          <button className="pb-primary" disabled={transferSubmitting} onClick={()=>requestPin("transfer")}><ShieldCheck size={16}/> {route==="bank" && resolved?.provider==="paystack"?"Initiate Paystack sandbox transfer":"Record simulated transfer"}</button>
        </div>}
      </>}
      <footer className="pb-flow-footer">PAYBRIDGE <span>Sandbox experience · No real funds moved</span></footer>
    </section>
  </div>
      {pinStep && <div className="pb-pin-backdrop"><section className="pb-pin-panel" role="dialog" aria-modal="true" aria-labelledby="pb-pin-title"><div className="pb-pin-icon"><ShieldCheck size={24}/></div><span className="pb-kicker">PAYBRIDGE · SANDBOX CHECKOUT</span><h2 id="pb-pin-title">Confirm with payment PIN</h2><p>Enter the six-digit demo PIN you created in Identity & Security.</p><label className="pb-pin-label">Payment PIN<input autoFocus inputMode="numeric" autoComplete="off" maxLength={6} value={pinEntry} onChange={e=>{setPinEntry(e.target.value.replace(/\D/g,"").slice(0,6));setPinError("");}} placeholder="••••••"/></label>{pinError&&<p className="pb-flow-error" role="alert">{pinError}</p>}<div className="pb-pin-actions"><button className="pb-secondary-action" onClick={()=>{setPinStep(false);setPendingKind("");setPinEntry("");setPinError("");}}>Cancel</button><button className="pb-primary" disabled={transferSubmitting} onClick={confirmPin}>{transferSubmitting?"Contacting Paystack sandbox…":"Confirm demo checkout"}</button></div><small>Demo only. No funds are moved. This browser-only PIN check is not production security.</small></section></div>}
    </>;
}
