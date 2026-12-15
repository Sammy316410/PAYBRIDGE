import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Banknote, Eye, EyeOff, Plus, RefreshCw, ShieldCheck, Wallet, X } from "lucide-react";
import { getPersonalWallet, postPersonalWalletOperation } from "./lib/payments-api.js";
import { currencyFractionDigits, fromMinorUnits, formatCurrency } from "./lib/currency.js";
import "./personal-wallet.css";

const ACTIONS=[
  {id:"sandbox_receive",label:"Receive",icon:ArrowDownLeft,detail:"Incoming demo money"},
  {id:"sandbox_send",label:"Send",icon:ArrowUpRight,detail:"PAYBRIDGE demo send"},
  {id:"sandbox_transfer",label:"Transfer",icon:ArrowLeftRight,detail:"Bank transfer demo"},
  {id:"sandbox_withdrawal",label:"Withdraw",icon:Banknote,detail:"Withdrawal simulation"},
  {id:"sandbox_topup",label:"Add money",icon:Plus,detail:"Bank or card demo"}
];
const TITLES={sandbox_receive:"Receive money",sandbox_send:"Send money",sandbox_transfer:"Bank transfer",sandbox_withdrawal:"Withdraw",sandbox_topup:"Add money"};
const SOURCES=["UBA · demo bank funding","Fidelity Bank · demo bank funding","Other bank · demo funding","Demo card funding"];
const incoming=op=>op==="sandbox_receive"||op==="sandbox_topup";
function toMinorUnits(value,currency){
  const raw=String(value||"").trim();
  if(!/^\d+(\.\d+)?$/.test(raw))throw new Error("Enter a valid amount.");
  const digits=currencyFractionDigits(currency),parts=raw.split(".");
  if((parts[1]||"").length>digits)throw new Error("This currency supports "+digits+" decimal places.");
  const minor=BigInt(parts[0])*(10n**BigInt(digits))+BigInt(((parts[1]||"")+"0".repeat(digits)).slice(0,digits)||"0");
  if(minor<=0n||minor>100000000000000n)throw new Error("Enter an amount within the supported sandbox limit.");
  return minor.toString();
}
function operationLabel(op){
  return ({sandbox_receive:"Money received",sandbox_topup:"Wallet funding",sandbox_send:"PAYBRIDGE send",sandbox_transfer:"Bank transfer",sandbox_withdrawal:"Withdrawal"})[op]||"Wallet activity";
}
export default function PersonalWalletPanel({accessToken,currency="NGN",accountNumber="",onTransferToBanks,refreshSignal=0}){
  const [wallet,setWallet]=useState({balances:[],transactions:[]});
  const [loading,setLoading]=useState(true),[refreshing,setRefreshing]=useState(false),[visible,setVisible]=useState(true);
  const [action,setAction]=useState(""),[amount,setAmount]=useState(""),[counterparty,setCounterparty]=useState("");
  const [source,setSource]=useState(SOURCES[0]),[note,setNote]=useState(""),[busy,setBusy]=useState(false);
  const [error,setError]=useState(""),[success,setSuccess]=useState(""),[showAll,setShowAll]=useState(false);
  const attemptRef=useRef({signature:"",idempotencyKey:"",reference:""});
  const refresh=useCallback(async quiet=>{
    if(!accessToken)return;
    quiet?setRefreshing(true):setLoading(true);
    try{setWallet(await getPersonalWallet(accessToken));}
    catch(e){setError(e.message||"Could not load your wallet.");}
    finally{setLoading(false);setRefreshing(false);}
  },[accessToken]);
  useEffect(()=>{refresh(false);},[refresh]);
  useEffect(()=>{if(refreshSignal>0)refresh(true);},[refreshSignal,refresh]);
  const balanceRow=useMemo(()=>wallet.balances?.find(x=>x.currencyCode===currency)||wallet.balances?.find(x=>x.currencyCode==="NGN"),[wallet.balances,currency]);
  const balance=balanceRow?formatCurrency(fromMinorUnits(balanceRow.availableMinor,balanceRow.currencyCode),balanceRow.currencyCode,balanceRow.currencyCode==="NGN"?"en-NG":"en-US"):formatCurrency(0,currency,currency==="NGN"?"en-NG":"en-US");
  function open(op){setAction(op);setAmount("");setCounterparty("");setNote("");setSource(SOURCES[0]);setError("");setSuccess("");}
  async function submit(event){
    event.preventDefault();setError("");setSuccess("");
    let amountMinor;
    try{amountMinor=toMinorUnits(amount,currency);}catch(e){setError(e.message);return;}
    const party=action==="sandbox_topup"?source:counterparty.trim();
    if(!party){setError(action==="sandbox_receive"?"Enter a sender label.":"Enter a recipient or destination label.");return;}
    setBusy(true);
    // An identical retry reuses the same key and reference, so a failed or repeated submit can never post twice.
    const signature=[action,amountMinor,currency,party,note.trim()].join("|");
    if(attemptRef.current.signature!==signature){
      const id=crypto.randomUUID().replaceAll("-","");
      attemptRef.current={signature,idempotencyKey:"pbpersonal_"+id,reference:"PBPER"+id.slice(0,18).toUpperCase()};
    }
    try{
      const result=await postPersonalWalletOperation(accessToken,{
        operation:action,amountMinor,currencyCode:currency,
        idempotencyKey:attemptRef.current.idempotencyKey,
        reference:attemptRef.current.reference,
        counterparty:party,note:note.trim()
      });
      attemptRef.current={signature:"",idempotencyKey:"",reference:""};
      setSuccess(TITLES[action]+" posted · "+formatCurrency(fromMinorUnits(result.amountMinor,currency),currency,currency==="NGN"?"en-NG":"en-US"));
      await refresh(true);
      setAction("");
    }catch(e){setError(e.message||"The wallet operation could not be posted.");}
    finally{setBusy(false);}
  }
  return <section className="personal-wallet">
    <div className="personal-wallet-card">
      <div className="personal-wallet-head"><span><Wallet size={16}/> PERSONAL WALLET</span><span className="personal-wallet-tag">SANDBOX</span></div>
      <div className="personal-wallet-balance-label">Available balance <button type="button" onClick={()=>setVisible(v=>!v)} aria-label={visible?"Hide balance":"Show balance"}>{visible?<Eye size={16}/>:<EyeOff size={16}/>}</button></div>
      <div className="personal-wallet-amount">{loading?"Loading…":visible?balance:"••••••••"}</div>
      <div className="personal-wallet-account-id">PAYBRIDGE account number · {accountNumber}</div>
      <div className="personal-wallet-foot"><span>Updates from posted wallet activity</span><button type="button" onClick={()=>refresh(true)} disabled={refreshing}><RefreshCw size={14}/>{refreshing?"Refreshing":"Refresh"}</button></div>
    </div>
    <div className="personal-wallet-actions">{ACTIONS.map(item=>{const Icon=item.icon;return <button key={item.id} type="button" onClick={()=>item.id==="sandbox_transfer"&&onTransferToBanks?onTransferToBanks():open(item.id)}><span><Icon size={19}/></span><b>{item.label}</b><small>{item.detail}</small></button>;})}</div>
    <div className="personal-wallet-history">
      <div className="personal-wallet-history-head"><div><b>Recent wallet activity</b><small>Posted entries from your personal ledger</small></div><button type="button" onClick={()=>setShowAll(v=>!v)}>{showAll?"Show less":"See all"}</button></div>
      {wallet.transactions?.length?wallet.transactions.slice(0,showAll?50:5).map(tx=><div className="personal-wallet-tx" key={tx.id}>
        <span className={incoming(tx.operation)?"incoming":"outgoing"}>{incoming(tx.operation)?<ArrowDownLeft size={17}/>:<ArrowUpRight size={17}/>}</span>
        <div><b>{operationLabel(tx.operation)}</b><small>{tx.counterparty||tx.note||tx.reference} · {tx.postedAt?new Date(tx.postedAt).toLocaleDateString():"Posted"}</small></div>
        <strong className={incoming(tx.operation)?"incoming":"outgoing"}>{(incoming(tx.operation)?"+":"−")+formatCurrency(fromMinorUnits(tx.amountMinor,tx.currencyCode),tx.currencyCode,tx.currencyCode==="NGN"?"en-NG":"en-US")}</strong>
      </div>):<div className="personal-wallet-empty">Your posted personal wallet activity will appear here.</div>}
    </div>
    <div className="personal-wallet-disclosure"><ShieldCheck size={15}/> Demo ledger only. Bank and card options are simulated; no real account or card details are requested.</div>
    {success&&<p className="personal-wallet-success" role="status">{success}</p>}
    {action&&<div className="personal-wallet-modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)setAction("");}}>
      <section className="personal-wallet-modal" role="dialog" aria-modal="true" aria-labelledby="personal-wallet-modal-title">
        <div className="personal-wallet-modal-head"><div><small>PERSONAL WALLET · SANDBOX</small><h3 id="personal-wallet-modal-title">{TITLES[action]}</h3></div><button type="button" onClick={()=>setAction("")} disabled={busy} aria-label="Close"><X size={19}/></button></div>
        <p className="personal-wallet-modal-copy">This creates a demo ledger entry. It does not contact a bank, charge a card, or move real money.</p>
        <form onSubmit={submit}>
          {action==="sandbox_topup"?<label>Funding source<select value={source} onChange={e=>setSource(e.target.value)}>{SOURCES.map(s=><option key={s}>{s}</option>)}</select></label>
          :<label>{action==="sandbox_receive"?"Sender label":action==="sandbox_send"?"PAYBRIDGE recipient label":action==="sandbox_transfer"?"Bank and recipient label":"Withdrawal destination label"}<input value={counterparty} onChange={e=>setCounterparty(e.target.value)} placeholder={action==="sandbox_receive"?"e.g. Demo sender":action==="sandbox_send"?"e.g. Demo PAYBRIDGE user":action==="sandbox_transfer"?"e.g. UBA · Demo recipient":"e.g. Demo destination"} maxLength={100} required/></label>}
          <label>Amount ({currency})<input type="number" inputMode="decimal" min="0.01" step={currency==="NGN"?"1":"0.01"} value={amount} onChange={e=>setAmount(e.target.value)} placeholder={currency==="NGN"?"e.g. 2000":"e.g. 20"} required/></label>
          <label>Note (optional)<input value={note} onChange={e=>setNote(e.target.value)} maxLength={160} placeholder="Add a short note"/></label>
          {error&&<p className="personal-wallet-error" role="alert">{error}</p>}
          <button className="personal-wallet-submit" type="submit" disabled={busy}>{busy?"Posting…":"Confirm "+TITLES[action].toLowerCase()}</button>
        </form>
      </section>
    </div>}
  </section>;
}
