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

export default function WalletFlows({action,onClose,onComplete,receipt,onReceiptClose,accessToken,providerEnabled=true}) {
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
  function requestPin(kind) { setError(""); void finish(kind); }