import { useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronDown, Gift, Search, Send, ShieldCheck, X } from "lucide-react";
import "./wallet-flows.css";

const giftCards = [
  {name:"YouTube",category:"Entertainment",tone:"red",mark:"▶ YouTube"},
  {name:"Spotify",category:"Music",tone:"spotify",mark:"◉ Spotify"},
  {name:"PlayStation",category:"Gaming",tone:"blue",mark:"PlayStation"},
  {name:"Netflix",category:"Entertainment",tone:"netflix",mark:"NETFLIX"},
  {name:"Xbox",category:"Gaming",tone:"xbox",mark:"◉ XBOX"},
  {name:"Amazon",category:"Shopping",tone:"amazon",mark:"amazon"},
  {name:"Apple Music",category:"Music",tone:"apple",mark:"♪ Music"},
  {name:"Twitch",category:"Entertainment",tone:"twitch",mark:"twitch"},
  {name:"Deliveroo",category:"Food",tone:"deliveroo",mark:"deliveroo"},
  {name:"Hulu",category:"Entertainment",tone:"hulu",mark:"hulu"},
  {name:"Apple TV",category:"Entertainment",tone:"appletv",mark:"tv+"},
  {name:"Deezer",category:"Music",tone:"deezer",mark:"♥ DEEZER"},
  {name:"Minecraft",category:"Gaming",tone:"minecraft",mark:"MINECRAFT"},
  {name:"Tidal",category:"Music",tone:"tidal",mark:"TIDAL"},
  {name:"Steam",category:"Gaming",tone:"steam",mark:"◉ STEAM"},
  {name:"Uber Eats",category:"Food",tone:"ubereats",mark:"Uber Eats"}
];
const categories = ["All categories","Entertainment","Music","Gaming","Shopping","Food"];
const money = (value,currency) => new Intl.NumberFormat("en-US",{style:"currency",currency,maximumFractionDigits:2}).format(Number(value)||0);

export default function WalletFlows({action,onClose,onComplete,receipt,onReceiptClose}) {
  const [step,setStep] = useState(1);
  const [transfer,setTransfer] = useState({recipient:"",account:"",amount:"",currency:"NGN",note:""});
  const [gift,setGift] = useState({brand:null,value:"25",currency:"USD",recipient:"",email:"",message:""});
  const [category,setCategory] = useState("All categories");
  const [search,setSearch] = useState("");
  const [sort,setSort] = useState("Popular");
  const [language,setLanguage] = useState("EN");
  const [error,setError] = useState("");
  const visibleCards = useMemo(()=>giftCards.filter(card=>(category==="All categories"||card.category===category)&&card.name.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>sort==="A–Z"?a.name.localeCompare(b.name):0),[category,search,sort]);
  if (!action && !receipt) return null;

  function finish(kind) {
    const id="PB-"+Date.now().toString(36).toUpperCase();
    const reference=id+"-"+Math.random().toString(36).slice(2,6).toUpperCase();
    if(kind==="transfer"){
      const amount=Number(transfer.amount);
      if(!transfer.recipient.trim()||!transfer.account.trim()||!Number.isFinite(amount)||amount<=0){setError("Enter a recipient, account reference and a valid amount.");return;}
      const record={id,reference,customer:transfer.recipient.trim(),email:"",amount,currencyCode:transfer.currency,asset:transfer.currency,network:"PAYBRIDGE demo transfer",status:"paid",created:"Just now",tx:"SIM-"+reference.slice(-6),note:transfer.note||"Sandbox transfer simulation",actionType:"transfer",destination:transfer.account.trim(),lastCheck:"Simulated successfully — no funds moved"};
      onComplete(record,{...record,kind:"transfer",recipientDetail:transfer.account.trim()});
    } else {
      const amount=Number(gift.value);
      if(!gift.brand||!gift.recipient.trim()||!gift.email.trim()||!Number.isFinite(amount)||amount<=0){setError("Choose a gift card and complete the recipient details.");return;}
      const record={id,reference,customer:gift.recipient.trim(),email:gift.email.trim(),amount,currencyCode:gift.currency,asset:gift.currency,network:"PAYBRIDGE demo gift card",status:"paid",created:"Just now",tx:"GIFT-"+reference.slice(-6),note:gift.brand.name+" · "+gift.message,actionType:"gift",destination:"Demo gift card catalogue",lastCheck:"Demo purchase completed — not redeemable"};
      onComplete(record,{...record,kind:"gift",category:gift.brand.name});
    }
  }

  if (!action && receipt) return <div className="pb-flow-backdrop"><section className="pb-flow pb-receipt-flow"><div className="pb-receipt-icon"><CheckCircle2 size={34}/></div><span className="pb-kicker">PAYBRIDGE · DEMO RECEIPT</span><h2>{receipt.kind==="transfer"?"Transfer successful!":"Gift order created!"}</h2><p className="pb-receipt-subtitle">{receipt.kind==="transfer"?"Your transfer demo has been recorded.":"Your gift-card demo order has been recorded."}</p><div className="pb-receipt-total">{money(receipt.amount,receipt.currencyCode||"USD")}</div><div className="pb-review-rows"><div><span>Reference</span><b>{receipt.reference}</b></div><div><span>{receipt.kind==="transfer"?"Recipient":"Gift card"}</span><b>{receipt.kind==="transfer"?receipt.customer:(receipt.note||"Gift card").split(" · ")[0]}</b></div><div><span>Status</span><b>Demo completed</b></div><div><span>Payment status</span><b>Not processed</b></div></div><div className="pb-provider-note"><ShieldCheck size={15}/> {receipt.kind==="transfer"?"No money was moved. No bank or wallet was contacted.":"No redeemable gift-card code was issued and no supplier was charged."}</div><button className="pb-primary" onClick={onReceiptClose}>Return to PAYBRIDGE</button><p className="pb-receipt-ref">Keep this reference for your demo walkthrough: {receipt.reference}</p></section></div>;
  return <div className="pb-flow-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
    <section className={"pb-flow "+(action==="gift"?"pb-gift-flow":"pb-transfer-flow")}>
      <header className="pb-flow-header">
        <button className="pb-back" onClick={()=>step>1?setStep(step-1):onClose()} aria-label="Back"><ArrowLeft size={18}/></button>
        <div><span className="pb-kicker">{action==="gift"?"PAYBRIDGE GIFT STUDIO":"PAYBRIDGE TRANSFERS"}</span><h2>{action==="gift"?"All our gift cards":step===1?"Transfer":"Review transfer"}</h2></div>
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
            <button className="pb-primary pb-gift-submit" onClick={()=>finish("gift")}>Create demo gift order <ArrowRight size={16}/></button>
          </div>
        </>}
      </> : <>
        <div className="pb-stepper"><span className="active">01 <small>Amount</small></span><i/><span className={step>=2?"active":""}>02 <small>Review</small></span><i/><span>03 <small>Done</small></span></div>
        {step===1 ? <div className="pb-transfer-entry">
          <div className="pb-recipient-strip"><button className="pb-add-recipient">+</button>{["AM","KB","EO","JD"].map((v,i)=><button key={v} className="pb-person" onClick={()=>setTransfer({...transfer,recipient:["Amir","Kelvin","Ella","James"][i],account:"DEMO-"+v+"-5961"})}><span>{v}</span><small>{["Amir","Kelvin","Ella","James"][i]}</small></button>)}</div>
          <label className="pb-field-label">Recipient name<input value={transfer.recipient} onChange={e=>setTransfer({...transfer,recipient:e.target.value})} placeholder="Who are you sending to?"/></label>
          <label className="pb-field-label">Account / wallet reference<input value={transfer.account} onChange={e=>setTransfer({...transfer,account:e.target.value})} placeholder="Enter recipient reference"/></label>
          <div className="pb-amount-entry"><span>AMOUNT TO SEND</span><div><b>{money(transfer.amount||0,transfer.currency)}</b><select value={transfer.currency} onChange={e=>setTransfer({...transfer,currency:e.target.value})}><option>NGN</option><option>USD</option><option>EUR</option><option>GBP</option></select></div><small>Available demo balance · Not real funds</small></div>
          <div className="pb-keypad">{["1","2","3","4","5","6","7","8","9",".","0","⌫"].map(key=><button key={key} onClick={()=>setTransfer({...transfer,amount:key==="⌫"?transfer.amount.slice(0,-1):(transfer.amount+key).replace(/(\..*)\./g,"$1")})}>{key}</button>)}</div>
          <label className="pb-field-label">Add a note <small>OPTIONAL</small><input value={transfer.note} onChange={e=>setTransfer({...transfer,note:e.target.value})} placeholder="What's it for?"/></label>
          {error&&<p className="pb-flow-error">{error}</p>}
          <button className="pb-primary" onClick={()=>{if(!transfer.recipient.trim()||!transfer.account.trim()||Number(transfer.amount)<=0){setError("Enter recipient details and an amount greater than zero.");return;}setError("");setStep(2);}}>Continue <ArrowRight size={16}/></button>
        </div> : <div className="pb-transfer-review">
          <div className="pb-review-title"><span className="pb-avatar">{transfer.recipient.slice(0,1).toUpperCase()||"?"}</span><div><b>{transfer.recipient}</b><small>{transfer.account}</small></div><span className="pb-to">RECIPIENT</span></div>
          <div className="pb-review-rows"><div><span>Transaction ID</span><b>Generated on completion</b></div><div><span>Recipient</span><b>{transfer.recipient}</b></div><div><span>Amount</span><b>{money(transfer.amount,transfer.currency)}</b></div><div><span>Demo fee</span><b>{money(0,transfer.currency)}</b></div><div className="total"><span>Total amount</span><b>{money(transfer.amount,transfer.currency)}</b></div></div>
          {transfer.note&&<p className="pb-review-note">Note: {transfer.note}</p>}
          <div className="pb-provider-note"><ShieldCheck size={15}/> Review screen is simulated. Confirming creates a local demo receipt only; no bank or wallet is contacted.</div>
          {error&&<p className="pb-flow-error">{error}</p>}
          <button className="pb-primary" onClick={()=>finish("transfer")}><ShieldCheck size={16}/> Confirm demo transfer</button>
        </div>}
      </>}
      <footer className="pb-flow-footer">PAYBRIDGE <span>Secure demo experience · No real funds moved</span></footer>
    </section>
  </div>;
}
