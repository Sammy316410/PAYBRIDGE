import { useEffect, useMemo, useState } from "react";
import { createFiatCheckout, createPaymentRequest, getMerchantBalance, listFiatPaymentIntents, listMerchantLedger, listMerchantReconciliation, listPaymentRequests, postSandboxWalletOperation, runMerchantReconciliation, verifyFiatCheckout, verifySandboxPayment } from "./lib/payments-api.js";
import { currencyFractionDigits } from "./lib/currency.js";
import { verifyPaymentEvent } from "./verification.js";
import WalletFlows from "./WalletFlows.jsx";
import BusinessWalletActions from "./BusinessWalletActions.jsx";
import { formatCurrency, fromMinorUnits } from "./lib/currency.js";
import SecurityCenter from "./SecurityCenter.jsx";
import {
  Activity, ArrowDownLeft, ArrowUpRight, Check, CheckCircle2, ChevronDown,
  ChevronLeft, ChevronRight, CircleAlert, Clipboard, Clock3, Copy, CreditCard,
  Download, ExternalLink, Eye, EyeOff, Filter, Gift, Globe2, LayoutDashboard, Link2, Menu, MoreHorizontal,
  Plus, Receipt, Search, Send, ShieldCheck, Sparkles, Wallet, X, Zap
} from "lucide-react";

const seedRequests = [
  { id:"PB-20841", customer:"Northstar Studio", email:"accounts@northstar.studio", amount:1250, asset:"USDC", network:"Base", reference:"PB-20841-X7K2", status:"attention", created:"Today, 10:42 AM", tx:"0x8c1d…a91f", txHash:"0x" + "a".repeat(64), destination:"sandbox:merchant:base", note:"Website redesign — milestone 2", lastCheck:"Sample payload only — no independent chain verification" },
  { id:"PB-20840", customer:"Morrow Supply Co.", email:"finance@morrowsupply.co", amount:480, asset:"USDT", network:"Polygon", reference:"PB-20840-M3Q8", status:"pending", created:"Today, 10:18 AM", tx:"—", txHash:"", destination:"sandbox:merchant:polygon", note:"Wholesale order #MS-1048" },
  { id:"PB-20839", customer:"Aster Creative", email:"hello@astercreative.io", amount:320, asset:"USDC", network:"Ethereum", reference:"PB-20839-R9W1", status:"attention", created:"Today, 9:56 AM", tx:"0x7af2…0c3b", txHash:"0x" + "b".repeat(64), destination:"sandbox:merchant:ethereum", note:"Brand identity package", lastCheck:"Network mismatch" },
  { id:"PB-20838", customer:"Kora Logistics", email:"payables@koralogistics.com", amount:2100, asset:"USDT", network:"Arbitrum", reference:"PB-20838-L2P6", status:"attention", created:"Today, 9:21 AM", tx:"0x31b9…ee04", txHash:"0x" + "c".repeat(64), destination:"sandbox:merchant:arbitrum", note:"Freight invoice #KL-220", lastCheck:"Sample payload only — no independent chain verification" },
  { id:"PB-20837", customer:"Fieldnote Labs", email:"ops@fieldnote.dev", amount:89, asset:"USDC", network:"Base", reference:"PB-20837-C5N4", status:"expired", created:"Yesterday, 4:08 PM", tx:"—", txHash:"", destination:"sandbox:merchant:base", note:"Monthly workspace plan" },
  { id:"PB-20836", customer:"Juniper Market", email:"team@junipermarket.co", amount:760, asset:"USDT", network:"Polygon", reference:"PB-20836-H8D1", status:"attention", created:"Yesterday, 2:33 PM", tx:"0x9de0…7b12", txHash:"0x" + "d".repeat(64), destination:"sandbox:merchant:polygon", note:"Inventory restock", lastCheck:"Sample payload only — no independent chain verification" }
];

const money = (value, currency = "USD") => formatCurrency(value, currency, "en-US");
const formatDateTime = (value) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleString(undefined, { dateStyle:"medium", timeStyle:"short" }); };
const statusLabel = { paid:"Verified · sandbox", pending:"Awaiting payment", attention:"Needs review", failed:"Failed", expired:"Expired", cancelled:"Cancelled" };

const reviewReasonLabels = {
  amount_mismatch: "The amount received does not match the payment request.",
  currency_mismatch: "The payment currency does not match the request.",
  reference_mismatch: "The payment reference does not match this request.",
  provider_status_not_successful: "The provider has not confirmed a successful payment.",
  invalid_amount: "The provider returned an invalid payment amount.",
  unsafe_amount: "The amount is outside the supported safe range.",
  transaction_not_found: "The provider could not find this transaction.",
  verification_unavailable: "Provider confirmation is temporarily unavailable.",
  provider_verification_failed: "Provider confirmation could not be completed."
};

function verificationMessage(status, reasons = [], accepted = false) {
  if (accepted) return "Provider verification passed";
  const state = String(status || "unknown").toLowerCase();
  if (["pending", "processing", "initiated", "queued", "awaiting"].includes(state)) {
    return "Awaiting provider confirmation";
  }
  const explanations = (Array.isArray(reasons) ? reasons : [])
    .map((reason) => {
      const key = String(reason || "").toLowerCase();
      if (reviewReasonLabels[key]) return reviewReasonLabels[key];
      return key.replaceAll("_", " ").replace(/^./, (letter) => letter.toUpperCase()) + ".";
    })
    .filter(Boolean);
  if (["review", "unknown", "underpaid", "overpaid", "reconciliation_pending"].includes(state) || explanations.length) {
    return "Needs review: " + (explanations.length ? explanations.join(" ") : "Provider verification needs manual review.");
  }
  if (["failed", "cancelled", "expired"].includes(state)) {
    return "Payment was not confirmed. Do not fulfil the order.";
  }
  return "Provider status: " + state.replaceAll("_", " ") + ". Do not fulfil until confirmed.";
}

function fromDbRow(row) {
  const metadata = row.metadata || {};
  const rawStatus = row.status;
  return {
    id: row.reference, dbId: row.id, reference: row.reference,
    customer: metadata.customer || row.description || "Customer payment",
    email: metadata.email || "", amount: Number(row.amount), asset: row.asset,
    network: row.network,
    status: rawStatus === "pending" ? "pending" : rawStatus === "failed" ? "failed" : rawStatus === "expired" ? "expired" : rawStatus === "cancelled" ? "cancelled" : "attention",
    created: formatDateTime(row.created_at), tx: "—", txHash: "",
    note: row.description || metadata.note || "", destination: row.destination,
    lastCheck: rawStatus === "pending" ? "" : rawStatus === "paid" ? "Legacy sandbox payload — not independently verified" : Array.isArray(metadata.reviewReasons || metadata.review_reasons || metadata.verificationReasons) && (metadata.reviewReasons || metadata.review_reasons || metadata.verificationReasons).length ? verificationMessage("review", metadata.reviewReasons || metadata.review_reasons || metadata.verificationReasons) : rawStatus === "failed" ? "Payment failed. Do not fulfil." : rawStatus === "expired" ? "Payment request expired." : "Manual review required before fulfilment."
  };
}

function fromFiatRow(row) {
  const raw = String(row.status || "pending");
  const status = ["paid", "reconciled"].includes(raw) ? "paid"
    : raw === "failed" ? "failed" : raw === "expired" ? "expired" : raw === "cancelled" ? "cancelled"
    : ["review", "unknown", "underpaid", "overpaid", "reconciliation_pending"].includes(raw) ? "attention" : "pending";
  return {
    id: row.reference, dbId: row.id, fiatIntentId: row.id, reference: row.reference,
    customer: row.customerName || "Fiat checkout", email: row.customerEmail || "", amount: Number(row.amount),
    currencyCode: row.currencyCode, asset: row.currencyCode, network: "Paystack",
    providerCode: row.providerCode, status, created: formatDateTime(row.createdAt),
    tx: row.providerReference || "—", txHash: "", destination: "Paystack hosted checkout",
    note: "Provider-backed sandbox checkout",
    paymentUrl: `${window.location.origin}/pay/${encodeURIComponent(row.reference)}`,
    lastCheck: verificationMessage(raw, row.lastProviderVerification?.reasons || [], raw === "paid" || raw === "reconciled")
  };
}

function Badge({ status }) {
  const Icon = status === "paid" ? CheckCircle2 : status === "pending" ? Clock3 : status === "attention" ? CircleAlert : X;
  return <span className={"badge badge-" + status}><Icon size={13}/>{statusLabel[status]}</span>;
}

function App({ session, user, profile, onSignOut, demoMode = false, onExitDemo }) {
  const [requests, setRequests] = useState(() => demoMode ? seedRequests : []);
  const [loadingRequests, setLoadingRequests] = useState(!demoMode);
  const businessName = demoMode ? "Northstar Commerce" : user?.user_metadata?.business_name || user?.email?.split("@")[0] || "Merchant";
  const displayName = demoMode ? "Demo Merchant" : user?.user_metadata?.full_name || user?.email?.split("@")[0] || "Merchant";
  const [activeTab, setActiveTab] = useState("Active");
  const [query, setQuery] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [showVerify, setShowVerify] = useState(null);
  const [showDetails, setShowDetails] = useState(null);
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ customer:"", email:"", amount:"", asset:"USDC", network:"Base", note:"", paymentType:"fiat", currencyCode:"NGN" });
  const [scenario, setScenario] = useState("match");
  const [mobileNav, setMobileNav] = useState(false);
  const [showSecurityCenter, setShowSecurityCenter] = useState(false);
  const [demoPaymentPin, setDemoPaymentPin] = useState("");
  const [activeScreen, setActiveScreen] = useState(() => profile?.account_type === "business" ? "operations" : "home");
  const [walletAction, setWalletAction] = useState(null);
  const [walletActionRecords, setWalletActionRecords] = useState(() => demoMode ? [
    { id:"DEMO-TX-10482", reference:"PB-DEMO-10482", customer:"Amara Okafor", email:"", amount:85000, currencyCode:"NGN", asset:"NGN", network:"PAYBRIDGE demo transfer", status:"paid", created:"Today, 11:24 AM", tx:"DEMO-10482", note:"Sample transfer receipt · No funds moved", actionType:"transfer", route:"paybridge", destination:"Demo PAYBRIDGE account", lastCheck:"Simulation only — no funds moved" },
    { id:"DEMO-GC-10481", reference:"PB-DEMO-10481", customer:"Daniel Eze", email:"", amount:25000, currencyCode:"NGN", asset:"NGN", network:"PAYBRIDGE demo gift card", status:"paid", created:"Today, 10:08 AM", tx:"GIFT-10481", note:"Sample gift order · Not redeemable", actionType:"gift", destination:"Demo gift card catalogue", lastCheck:"Simulation only — no supplier charged" }
  ] : []);
  const [transferForm, setTransferForm] = useState({ recipient:"", account:"", amount:"", currency:"NGN", note:"" });
  const [giftForm, setGiftForm] = useState({ category:"Shopping", value:"25", currency:"USD", recipient:"", email:"", message:"" });
  const [walletReceipt, setWalletReceipt] = useState(null);
  const [showReconciliation, setShowReconciliation] = useState(false);
  const [showLedger, setShowLedger] = useState(false);
  const [ledgerEntries, setLedgerEntries] = useState([]);
  const [loadingLedger, setLoadingLedger] = useState(false);
  const [merchantBalances, setMerchantBalances] = useState([]);
  const [loadingBalances, setLoadingBalances] = useState(false);
  const [balanceUpdatedAt, setBalanceUpdatedAt] = useState(null);
  const [reconciliationItems, setReconciliationItems] = useState([]);
  const [loadingReconciliation, setLoadingReconciliation] = useState(false);
  const [runningReconciliation, setRunningReconciliation] = useState(false);
  const [reconciliationOffset, setReconciliationOffset] = useState(0);

  useEffect(() => {
    if (demoMode) {
      setLoadingRequests(false);
      return;
    }
    let active = true;
    setLoadingRequests(true);
    Promise.all([
      listPaymentRequests(session.access_token),
      listFiatPaymentIntents(session.access_token).catch(() => [])
    ])
      .then(([rows, fiatIntents]) => { if (active) setRequests([...fiatIntents.map(fromFiatRow), ...rows.map(fromDbRow)]); })
      .catch((error) => { if (active) setNotice("Could not load payment requests: " + error.message); })
      .finally(() => { if (active) setLoadingRequests(false); });
    return () => { active = false; };
  }, [demoMode, session?.access_token]);

  useEffect(() => {
    if (demoMode || !session?.access_token) return;
    const params = new URLSearchParams(window.location.search);
    const reference = params.get("reference") || params.get("trxref");
    if (!reference) return;
    window.history.replaceState({}, document.title, window.location.pathname);
    verifyFiatCheckout(session.access_token, reference)
      .then(result => {
        const mapped = result.status === "paid" || result.status === "reconciled" ? "paid"
          : result.status === "failed" ? "failed" : result.status === "expired" ? "expired" : result.status === "cancelled" ? "cancelled"
          : ["review", "unknown", "underpaid", "overpaid", "reconciliation_pending"].includes(result.status) ? "attention" : "pending";
        setRequests(prev => prev.map(item => item.reference === reference
          ? { ...item, status: mapped, lastCheck: result.accepted ? "Provider verification passed" : verificationMessage(result.status, result.reasons || [], result.accepted) }
          : item));
        setNotice(result.accepted ? "Paystack confirmed the exact payment." : "Checkout returned. Provider status: " + result.status + ".");
      })
      .catch(error => setNotice("Checkout returned, but provider verification needs retry: " + error.message));
  }, [demoMode, session?.access_token]);

  useEffect(() => {
    if (demoMode || !session?.access_token || profile?.account_type !== "business") {
      setMerchantBalances([]);
      return;
    }
    let active = true;
    const refresh = async () => {
      try {
        const balances = await getMerchantBalance(session.access_token);
        if (active) {
          setMerchantBalances(balances);
          setBalanceUpdatedAt(new Date());
        }
      } catch {
        // Keep the last confirmed ledger snapshot visible during transient refresh errors.
      }
    };
    refresh();
    const timer = window.setInterval(refresh, 10000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [demoMode, session?.access_token, profile?.account_type]);

  const filtered = useMemo(() => requests.filter((r) => {
    const tabMatch = activeTab === "All requests" || (activeTab === "Active" && !["expired", "failed", "cancelled"].includes(r.status)) || (activeTab === "Verified" && r.status === "paid") || (activeTab === "Pending" && r.status === "pending") || (activeTab === "Needs review" && r.status === "attention") || (activeTab === "Expired" && r.status === "expired");
    const q = query.toLowerCase();
    return tabMatch && [r.id,r.customer,r.email,r.reference,r.network].some((v) => String(v).toLowerCase().includes(q));
  }), [requests, activeTab, query]);

  const verifiedCount = requests.filter(r => r.status === "paid").length;
  const pendingCount = requests.filter(r => r.status === "pending").length;
  const networkActivity = ["Paystack", "Base", "Polygon", "Ethereum", "Arbitrum"].map(name => ({name, count:requests.filter(r => r.network === name).length}));
  const recentVerificationActivity = requests.filter(r => r.verification || r.lastCheck).slice(0, 3);

  async function createRequest(e) {
    e.preventDefault();
    const amount = Number(form.amount);
    if (!form.customer.trim() || !Number.isFinite(amount) || amount <= 0) return;
    if (form.paymentType === "fiat" && !form.email.trim()) {
      setNotice("A customer email is required for a fiat checkout.");
      return;
    }
    if (!demoMode && form.paymentType === "fiat") {
      try {
        const result = await createFiatCheckout(session.access_token, {
          amount: form.amount, currencyCode: form.currencyCode, email: form.email, customerName: form.customer,
          idempotencyKey: crypto.randomUUID()
        });
        if (result.checkoutUrl) {
          const item = {
            id: result.reference, dbId: result.intentId, fiatIntentId: result.intentId,
            reference: result.reference, customer: form.customer.trim(), email: form.email.trim(),
            amount, currencyCode: form.currencyCode, asset: form.currencyCode, network: "Paystack",
            providerCode: "paystack", status: "pending", created: new Date().toLocaleString(),
            tx: "—", txHash: "", destination: "Paystack hosted checkout",
            note: form.note || "Provider-backed sandbox checkout",
            paymentUrl: `${window.location.origin}/pay/${encodeURIComponent(result.reference)}`,
            checkoutUrl: result.checkoutUrl,
            lastCheck: "Awaiting provider payment"
          };
          setRequests(prev => [item, ...prev]);
          setForm({ customer:"", email:"", amount:"", asset:"USDC", network:"Base", note:"", paymentType:"fiat", currencyCode:"NGN" });
          setShowCreate(false);
          setShowDetails(result.reference);
          setNotice("PAYBRIDGE payment link is ready. Share it with your customer; they choose when to continue to Paystack.");
          return;
        }
        setNotice("Checkout status: " + result.status + ". The provider has not returned a shareable checkout yet. Retry safely; do not create a duplicate.");
      } catch (error) {
        setNotice("Fiat checkout could not be created: " + error.message);
      }
      return;
    }
    if (demoMode) {
      const id = "PB-" + Date.now().toString(36).toUpperCase();
      const item = {
        ...form, id, amount, asset: form.paymentType === "fiat" ? form.currencyCode : form.asset,
        currencyCode: form.paymentType === "fiat" ? form.currencyCode : undefined,
        network: form.paymentType === "fiat" ? "Paystack demo" : form.network,
        reference:id + "-" + Math.random().toString(36).slice(2,6).toUpperCase(),
        destination:"sandbox:merchant:" + (form.paymentType === "fiat" ? "paystack" : form.network.toLowerCase()), status:"pending",
        created:"Just now", tx:"—", txHash:""
      };
      setRequests(prev => [item, ...prev]);
      setForm({ customer:"", email:"", amount:"", asset:"USDC", network:"Base", note:"", paymentType:"fiat", currencyCode:"NGN" });
      setShowCreate(false);
      setNotice("Demo payment request created locally.");
      return;
    }
    try {
      const reference = "PB-" + Date.now().toString(36).toUpperCase() + "-" + Math.random().toString(36).slice(2,6).toUpperCase();
      const row = await createPaymentRequest(session.access_token, {
        merchantId: user.id, reference, idempotencyKey: crypto.randomUUID(), amount,
        asset: form.asset, network: form.network,
        destination: "sandbox:merchant:" + form.network.toLowerCase(),
        description: form.note || null,
        metadata: { customer: form.customer, email: form.email, note: form.note }
      });
      if (row) setRequests(prev => [fromDbRow(row), ...prev]);
      setForm({ customer:"", email:"", amount:"", asset:"USDC", network:"Base", note:"", paymentType:"fiat", currencyCode:"NGN" });
      setShowCreate(false);
      setNotice("Payment request saved to the PAYBRIDGE database.");
    } catch (error) {
      setNotice("Request creation failed: " + error.message);
    }
  }

  async function runVerification() {
    const target = requests.find(r => r.id === showVerify);
    if (!target) return;
    if (target.fiatIntentId && !demoMode) {
      try {
        const result = await verifyFiatCheckout(session.access_token, target.fiatIntentId);
        const nextStatus = result.status === "paid" || result.status === "reconciled" ? "paid"
          : result.status === "failed" ? "failed" : result.status === "expired" ? "expired" : result.status === "cancelled" ? "cancelled"
          : ["review", "underpaid", "overpaid", "reconciliation_pending"].includes(result.status) ? "attention" : "pending";
        setRequests(prev => prev.map(r => r.id === target.id ? { ...r, status: nextStatus, lastCheck: result.accepted ? "Provider verification passed" : verificationMessage(result.status, result.reasons || [], result.accepted) } : r));
        setShowVerify(null);
        setNotice(result.accepted ? "Paystack confirmed the exact payment." : verificationMessage(result.status, result.reasons || [], result.accepted));
      } catch (error) {
        setNotice("Provider verification failed: " + error.message);
      }
      return;
    }
    const duplicateTarget = requests.find(r => r.txHash && r.network.toLowerCase() === target.network.toLowerCase());
    if (scenario === "duplicate" && !duplicateTarget) {
      setNotice("Verify a payment on this network first, then test the duplicate scenario.");
      return;
    }
    const txHash = scenario === "duplicate"
      ? duplicateTarget.txHash
      : "0x" + Array.from({length:64}, () => Math.floor(Math.random()*16).toString(16)).join("");
    const event = {
      amount: scenario === "underpay" ? Math.max(0.01, target.amount - 12) : scenario === "overpay" ? target.amount + 12 : target.amount,
      asset: scenario === "wrong-asset" ? (target.asset === "USDC" ? "USDT" : "USDC") : target.asset,
      network: scenario === "wrong-network" ? (target.network === "Base" ? "Polygon" : "Base") : target.network,
      reference: scenario === "wrong-reference" ? "PB-INVALID-REFERENCE" : target.reference,
      destination: scenario === "wrong-destination" ? "sandbox:merchant:wrong" : target.destination,
      txHash
    };
    if (demoMode) {
      const result = verifyPaymentEvent(target, event, { seenTransactionHashes: requests.map(r => r.txHash).filter(Boolean) });
      const payloadOnly = result.accepted;
      const safeResult = payloadOnly
        ? { ...result, accepted: false, status: "review", reasons: ["sandbox_payload_not_independently_verified"] }
        : result;
      const summary = payloadOnly ? "Payload matched, but no independent on-chain verification was performed" : result.reasons.join(", ");
      setRequests(prev => prev.map(r => r.id === target.id ? {
        ...r, status:"attention", tx:txHash.slice(0,6) + "…" + txHash.slice(-4),
        txHash, lastCheck:summary, verification:safeResult
      } : r));
      setShowVerify(null);
      setNotice("Sandbox payload recorded for review only. No on-chain verification was performed.");
      return;
    }
    if (!target.dbId) return;
    try {
      const result = await verifySandboxPayment(session.access_token, {
        paymentRequestId: target.dbId, transactionHash: txHash,
        amount: event.amount, asset: event.asset, network: event.network,
        destination: event.destination, reference: event.reference, confirmations: 1
      });
      const reasonLabels = {
        underpayment:"Underpayment detected", overpayment:"Overpayment detected",
        asset_mismatch:"Asset mismatch", network_mismatch:"Network mismatch",
        reference_mismatch:"Payment reference mismatch", destination_mismatch:"Destination mismatch",
        request_already_paid:"Request already paid", request_expired:"Request expired",
        request_cancelled:"Request cancelled",
        sandbox_payload_not_independently_verified:"Sandbox payload was not independently verified"
      };
      const summary = result.accepted ? "All verification checks passed" : result.reasons.map(reason => reasonLabels[reason] || reason).join(", ");
      const nextStatus = result.requestStatus === "paid" ? "paid" : result.requestStatus === "expired" ? "expired" : "attention";
      setRequests(prev => prev.map(r => r.id === target.id ? {
        ...r, status:nextStatus, tx:txHash.slice(0,6) + "…" + txHash.slice(-4),
        txHash, lastCheck:summary, verification:result
      } : r));
      setShowVerify(null);
      setNotice(result.accepted ? "Sandbox event verified and saved." : "Sandbox event recorded for review: " + summary + ".");
    } catch (error) {
      setNotice("Verification failed: " + error.message);
    }
  }

  async function refreshReconciliation(run = false) {
    if (demoMode) {
      setNotice("Reconciliation is available in the authenticated merchant workspace, not the local demo.");
      return;
    }
    if (!session?.access_token) return;
    setLoadingReconciliation(true);
    if (run) setRunningReconciliation(true);
    try {
      if (run) {
        const result = await runMerchantReconciliation(session.access_token, 25, reconciliationOffset);
        setReconciliationOffset(result.nextOffset ?? 0);
        setNotice(`Reconciliation batch complete: ${result.matched} matched, ${result.exceptions} exceptions.`);
      }
      const items = await listMerchantReconciliation(session.access_token);
      setReconciliationItems(items);
    } catch (error) {
      setNotice("Reconciliation could not be loaded: " + error.message);
    } finally {
      setLoadingReconciliation(false);
      setRunningReconciliation(false);
    }
  }

  async function refreshMerchantBalance() {
    if (demoMode || !session?.access_token) {
      setMerchantBalances([]);
      return;
    }
    setLoadingBalances(true);
    try {
      const balances = await getMerchantBalance(session.access_token);
      setMerchantBalances(balances);
      setBalanceUpdatedAt(new Date());
    } catch (error) {
      setNotice("Available balance could not be refreshed: " + error.message);
    } finally {
      setLoadingBalances(false);
    }
  }

  async function refreshLedger() {
    if (demoMode) {
      setLedgerEntries([]);
      setNotice("The ledger is available for authenticated Business accounts. Demo mode does not read hosted ledger records.");
      return;
    }
    if (!session?.access_token) return;
    setLoadingLedger(true);
    try {
      const items = await listMerchantLedger(session.access_token);
      setLedgerEntries(items);
    } catch (error) {
      setNotice("Ledger entries could not be loaded: " + error.message);
    } finally {
      setLoadingLedger(false);
    }
  }

  async function copyText(value) {
    try { await navigator.clipboard.writeText(value); setNotice("Copied to clipboard."); }
    catch { setNotice("Copy is unavailable in this browser."); }
  }

  const verifiedByCurrency = requests.filter(r => r.status === "paid" && r.currencyCode).reduce((totals, item) => {
    const currency = item.currencyCode;
    totals[currency] = (totals[currency] || 0) + Number(item.amount || 0);
    return totals;
  }, {});
  const recentHomeItems = [...walletActionRecords, ...requests].slice(0, 4);

  function completeWalletAction(event) {
    event.preventDefault();
    const id = "PB-" + Date.now().toString(36).toUpperCase();
    const reference = id + "-" + Math.random().toString(36).slice(2,6).toUpperCase();
    if (walletAction === "transfer") {
      const amount = Number(transferForm.amount);
      if (!transferForm.recipient.trim() || !transferForm.account.trim() || !Number.isFinite(amount) || amount <= 0) {
        setNotice("Enter a recipient, account or wallet reference, and a valid amount.");
        return;
      }
      const record = {
        id, reference, customer: transferForm.recipient.trim(), email:"", amount,
        currencyCode:transferForm.currency, asset:transferForm.currency, network:"PAYBRIDGE demo transfer",
        status:"paid", created:"Just now", tx:"SIM-" + reference.slice(-6),
        note:transferForm.note || "Sandbox transfer simulation", actionType:"transfer",
        destination:transferForm.account.trim(), lastCheck:"Simulated successfully — no funds moved"
      };
      setWalletActionRecords(prev => [record, ...prev]);
      setWalletReceipt({ ...record, kind:"transfer", recipientDetail:transferForm.account.trim() });
      setTransferForm({ recipient:"", account:"", amount:"", currency:"NGN", note:"" });
    } else if (walletAction === "gift") {
      const amount = Number(giftForm.value);
      if (!giftForm.recipient.trim() || !giftForm.email.trim() || !Number.isFinite(amount) || amount <= 0) {
        setNotice("Enter the recipient's name and a valid email address.");
        return;
      }
      const record = {
        id, reference, customer:giftForm.recipient.trim(), email:giftForm.email.trim(),
        amount, currencyCode:giftForm.currency, asset:giftForm.currency, network:"PAYBRIDGE demo gift card",
        status:"paid", created:"Just now", tx:"GIFT-" + reference.slice(-6),
        note:giftForm.category + " gift card · " + giftForm.message,
        actionType:"gift", destination:"Demo gift card catalogue",
        lastCheck:"Demo purchase completed — not redeemable"
      };
      setWalletActionRecords(prev => [record, ...prev]);
      setWalletReceipt({ ...record, kind:"gift", category:giftForm.category });
      setGiftForm({ category:"Shopping", value:"25", currency:"USD", recipient:"", email:"", message:"" });
    }
    setWalletAction(null);
  }

  if (activeScreen === "home") {
    return <div className="wallet-home">
      <header className="wallet-header">
        <div className="wallet-brand"><span className="wallet-brand-mark"><ArrowDownLeft size={19}/></span><span>PAYBRIDGE</span></div>
        <div className="wallet-header-actions">
          <span className="wallet-sandbox"><i/>SANDBOX</span>
          <button className="wallet-avatar" onClick={() => setShowSecurityCenter(true)} aria-label="Open identity and security centre">{displayName.slice(0,2).toUpperCase()}</button>
        </div>
      </header>
      <main className="wallet-main">
        <section className="wallet-greeting">
          <div><p>PAYMENT OPERATIONS</p><h1>Hello, {displayName.split(/[\s@]/)[0]} 👋</h1><span>Create payment links, verify provider results, and keep records aligned.</span></div>
          <button className="wallet-dashboard-link" onClick={() => setActiveScreen("operations")}><LayoutDashboard size={16}/> Business workspace <ChevronRight size={16}/></button>
        </section>

        <section className="wallet-balance-card wallet-verification-card">
          <div className="wallet-balance-top"><span>PAYMENT VERIFICATION</span><span className="wallet-secure"><ShieldCheck size={14}/> SANDBOX</span></div>
          <div className="wallet-verification-title">Know when a payment is confirmed.</div>
          <p className="wallet-balance-note">PAYBRIDGE checks the provider payment result before a merchant fulfils an order. It does not hold customer funds.</p>
          <div className="wallet-verified-heading">Verified Paystack test volume</div>
          {Object.keys(verifiedByCurrency).length
            ? <div className="wallet-currency-totals">{Object.entries(verifiedByCurrency).map(([currency, amount]) => <div key={currency}><strong>{money(amount, currency.length === 3 ? currency : "USD")}</strong><small>{currency} · sandbox verified</small></div>)}</div>
            : <div className="wallet-no-balance">No verified payments yet</div>}
          <button className="wallet-history-link" onClick={() => setActiveScreen("operations")}>Open payment workspace <ChevronRight size={16}/></button>
        </section>

        <section className="wallet-process-strip" aria-label="How PAYBRIDGE works">
          <div><span>01</span><b>Create a link</b></div>
          <div><span>02</span><b>Customer pays</b></div>
          <div><span>03</span><b>Webhook + server verification</b></div>
          <div><span>04</span><b>Ledger + reconciliation</b></div>
        </section>

        <section className="wallet-actions-section">
          <div className="wallet-section-heading"><h2>Quick actions</h2><span>Simple tools to get started</span></div>
          <div className="wallet-action-grid">
            <button onClick={() => { setActiveScreen("operations"); setShowCreate(true); setForm(current => ({...current, paymentType:"fiat"})); }}><span className="wallet-action-icon green"><Plus size={21}/></span><b>Create payment</b><small>Start a new checkout</small></button>
            <button onClick={() => { setActiveScreen("operations"); setShowCreate(true); }}><span className="wallet-action-icon blue"><ArrowDownLeft size={21}/></span><b>Receive payment</b><small>Create a payment request</small></button>
            <button onClick={() => { setWalletReceipt(null); setWalletAction("transfer"); }}><span className="wallet-action-icon purple"><Send size={21}/></span><b>Transfer simulation</b><small>Demo only · no funds moved</small></button>
            <button onClick={() => { setWalletReceipt(null); setWalletAction("gift"); }}><span className="wallet-action-icon orange"><Gift size={21}/></span><b>Gift card simulation</b><small>Demo only · not redeemable</small></button>
          </div>
        </section>

        <section className="wallet-lower-grid">
          <div className="wallet-panel">
            <div className="wallet-section-heading"><div><h2>Recent activity</h2><span>Your latest payment requests</span></div><button onClick={() => setActiveScreen("operations")}>See all <ChevronRight size={15}/></button></div>
            {recentHomeItems.length ? <div className="wallet-activity-list">{recentHomeItems.map(item => <button key={item.id} className="wallet-activity-row" onClick={() => { if (item.actionType) setWalletReceipt({ ...item, kind:item.actionType, recipientDetail:item.destination, category:item.note }); else { setActiveScreen("operations"); setShowDetails(item.id); } }}>
              <span className={"wallet-activity-icon " + (item.status === "paid" ? "is-paid" : item.status === "attention" ? "is-attention" : "is-pending")}>{item.status === "paid" ? <CheckCircle2 size={17}/> : item.status === "attention" ? <CircleAlert size={17}/> : <Clock3 size={17}/>}</span>
              <span className="wallet-activity-copy"><b>{item.customer}</b><small>{item.created} · {item.network}</small></span>
              <span className="wallet-activity-amount"><b>{money(item.amount, item.currencyCode || "USD")}</b><small>{item.actionType ? "Demo completed" : (statusLabel[item.status] || item.status)}</small></span>
            </button>)}</div> : <div className="wallet-empty-activity">Your payment activity will appear here once you create a request.</div>}
          </div>
          <aside className="wallet-help-panel"><span className="wallet-help-icon"><ShieldCheck size={22}/></span><h3>Payments, made clearer.</h3><p>Every payment request has a reference and a verification status, so you can see what has been confirmed and what still needs attention.</p><button onClick={() => setActiveScreen("operations")}>Open payment workspace <ChevronRight size={15}/></button></aside>
        </section>
        <footer className="wallet-footer"><span>PAYBRIDGE</span><span>Sandbox environment · No real funds are transferred</span></footer>
      </main>
      {notice && <div className="toast"><CheckCircle2 size={17}/>{notice}<button onClick={()=>setNotice("")}><X size={15}/></button></div>}
      <WalletFlows accessToken={session?.access_token} pinConfigured={Boolean(demoPaymentPin)} verifyDemoPin={(candidate) => Boolean(demoPaymentPin) && candidate === demoPaymentPin} action={walletAction} receipt={walletReceipt} onClose={()=>setWalletAction(null)} onReceiptClose={()=>setWalletReceipt(null)} onComplete={async (record,receipt)=>{if(!demoMode&&receipt?.kind==="transfer"){if(receipt.provider==="paystack"&&!["success","processed","completed"].includes(String(record.status||"").toLowerCase())){const providerState=String(record.status||"unknown").toLowerCase();const failed=["failed","rejected","cancelled"].includes(providerState);record={...record,status:failed?"failed":"pending"};receipt={...receipt,status:record.status,walletDebited:false};setWalletActionRecords(prev=>[record,...prev]);setWalletReceipt(receipt);setWalletAction(null);return;}const currencyCode=String(record.currencyCode||"NGN").toUpperCase();const raw=String(record.amount||"").trim();if(!/^[0-9]+(\.[0-9]+)?$/.test(raw))throw new Error("Invalid transfer amount. No balance was changed.");const digits=currencyFractionDigits(currencyCode);const [whole,fraction=""]=raw.split(".");if(fraction.length>digits)throw new Error("Too many decimal places. No balance was changed.");const amountMinor=(BigInt(whole)*(10n**BigInt(digits))+BigInt((fraction+"0".repeat(digits)).slice(0,digits)||"0")).toString();const debit=await postSandboxWalletOperation(session.access_token,{operation:"sandbox_send",amountMinor,currencyCode,idempotencyKey:"pbtransfer_"+crypto.randomUUID().replaceAll("-",""),reference:"PBTR"+crypto.randomUUID().replaceAll("-","").slice(0,18).toUpperCase(),counterparty:[record.customer,record.destination].filter(Boolean).join(" · ").slice(0,100),note:record.note||"Sandbox bank transfer"});if(debit?.status!=="posted")throw new Error("The wallet debit was not confirmed. No successful receipt was created.");record={...record,status:"success",walletDebitStatus:"posted",reference:debit.reference||record.reference};receipt={...receipt,status:"success",walletDebited:true,walletDebitStatus:"posted",reference:record.reference};await Promise.all([refreshMerchantBalance(),refreshLedger()]);}setWalletActionRecords(prev=>[record,...prev]);setWalletReceipt(receipt);setWalletAction(null);}}/>
      <SecurityCenter profile={profile} open={showSecurityCenter} onClose={() => setShowSecurityCenter(false)} demoPinConfigured={Boolean(demoPaymentPin)} onSetDemoPin={setDemoPaymentPin} />
    </div>;
  }

  return <div className="app-shell">
    <aside className={"sidebar " + (mobileNav ? "sidebar-open" : "")}>
      <div className="brand"><div className="brand-mark"><ArrowDownLeft size={20}/></div><span>PAYBRIDGE</span><button className="mobile-close icon-button" onClick={() => setMobileNav(false)}><X size={18}/></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <div className="workspace-switch" aria-label="Business workspace"><div className="workspace-avatar">{businessName.slice(0,1).toUpperCase()}</div><span><b>{businessName}</b><small>Business workspace</small></span><ChevronDown size={15}/></div>
      <nav className="side-nav">
        <button className="nav-item" onClick={() => setActiveScreen("home")}><Wallet size={18}/>Home</button>
        <div className="nav-item active" aria-current="page"><LayoutDashboard size={18}/>Overview</div>
        <button className="nav-item" onClick={() => setActiveTab("All requests")}><CreditCard size={18}/>Payment requests</button>
        <button className={"nav-item " + (showLedger ? "active" : "")} onClick={() => { const next = !showLedger; setShowLedger(next); if (next) refreshLedger(); }}><Receipt size={18}/>Ledger</button>
        
        <button className={"nav-item " + (showReconciliation ? "active" : "")} onClick={() => { setShowReconciliation(value => !value); if (!showReconciliation) refreshReconciliation(false); }}><Activity size={18}/>Reconciliation</button>
        
      </nav>
            <div className="sidebar-bottom">
        <div className="sandbox-card"><div className="sandbox-icon"><ShieldCheck size={17}/></div><div><b>Sandbox mode</b><small>Demo environment active</small></div><span className="live-dot"/></div>
        <button type="button" className="profile profile-action" onClick={demoMode ? onExitDemo : onSignOut}><div className="profile-avatar">{displayName.slice(0,2).toUpperCase()}</div><div><b>{displayName}</b><small>{demoMode ? "Exit demo" : "Sign out"}</small></div><MoreHorizontal size={18}/></button>
      </div>
    </aside>

    <main className="main-content">
      <header className="topbar">
        <button className="icon-button mobile-menu" onClick={() => setMobileNav(true)}><Menu size={20}/></button>
        <div className="breadcrumbs"><button className="breadcrumbs-home" onClick={() => setActiveScreen("home")}>Home</button><ChevronRight size={14}/> Workspace <ChevronRight size={14}/> <b>Overview</b></div>
        <div className="top-actions"><span className="environment-pill"><span className="live-dot"/>SANDBOX</span><div className="top-avatar">{displayName.slice(0,2).toUpperCase()}</div></div>
      </header>

      <div className="page-wrap">
        <section className="welcome-row">
          <div><div className="eyebrow"><Sparkles size={13}/> PAYMENT OPERATIONS</div><h1>Welcome, {displayName}</h1><p>Here's what's happening with your payment activity.</p></div>
          <button className="primary-button" onClick={() => setShowCreate(true)}><Plus size={17}/>Create payment request</button>
        </section>

        <section className="business-balance-card" aria-label="Business available balance">
          <div className="business-balance-heading">
            <div>
              <p className="business-balance-kicker">BUSINESS BALANCE · SANDBOX</p>
              <h2>Available sandbox balance</h2>
              <span>Includes sandbox wallet funding and verified Paystack test receipts. No real funds are held or moved.</span>
            </div>
            <button type="button" className="business-balance-refresh" onClick={refreshMerchantBalance} disabled={loadingBalances}>
              <Activity size={15}/>{loadingBalances ? "Refreshing…" : "Refresh balance"}
            </button>
          </div>
          <div className="business-balance-grid">
            {(merchantBalances.length ? merchantBalances : [{ currencyCode:"NGN", availableMinor:"0", totalReceivedMinor:"0" }]).map((balance) => {
              const currency = String(balance.currencyCode || "NGN").trim().toUpperCase();
              return <article className="business-balance-currency" key={currency}>
                <span className="business-balance-currency-code">{currency}</span>
                <strong>{money(fromMinorUnits(balance.availableMinor, currency), currency)}</strong>
                <div className="business-balance-received"><span>Customer payments received</span><b>{money(fromMinorUnits(balance.totalReceivedMinor, currency), currency)}</b></div>
              </article>;
            })}
          </div>
          {demoMode
            ? <div className="sandbox-notice"><ShieldCheck size={16}/><span>Sign in to a Business account to post sandbox wallet operations to the hosted ledger.</span></div>
            : <BusinessWalletActions
                accessToken={session?.access_token}
                onPosted={async () => {
                  await Promise.all([refreshMerchantBalance(), refreshLedger()]);
                  setShowLedger(true);
                }}
              />}
          <div className="business-balance-foot">
            <span><ShieldCheck size={14}/> Ledger-backed sandbox balance. No live funds move.</span>
            <small>{balanceUpdatedAt ? "Updated " + balanceUpdatedAt.toLocaleTimeString([], { hour:"2-digit", minute:"2-digit" }) : demoMode ? "Demo records do not change this ledger balance" : "Waiting for ledger balance…"}</small>
          </div>
        </section>

        <section className="metric-grid">
          <div className="metric-card metric-volume-card"><div className="metric-top"><span>Verified volume by currency</span><span className="metric-icon purple"><Activity size={17}/></span></div><div className="metric-value metric-value-stack">{Object.keys(verifiedByCurrency).length ? Object.entries(verifiedByCurrency).slice(0,2).map(([currency,amount]) => <span key={currency}>{money(amount, currency.length === 3 ? currency : "USD")} <small>{currency}</small></span>) : "—"}</div><div className="metric-foot"><span className="trend-up">Sandbox only</span><span>Provider-confirmed payments</span></div></div>
          <div className="metric-card"><div className="metric-top"><span>Verified requests</span><span className="metric-icon green"><CheckCircle2 size={17}/></span></div><div className="metric-value">{verifiedCount.toString().padStart(2,"0")}</div><div className="metric-foot"><span className="trend-up">Provider-confirmed only</span><span>Payment requests</span></div></div>
          <div className="metric-card"><div className="metric-top"><span>Awaiting payment</span><span className="metric-icon amber"><Clock3 size={17}/></span></div><div className="metric-value">{pendingCount.toString().padStart(2,"0")}</div><div className="metric-foot"><span>Open requests</span><span>Awaiting a matching event</span></div></div>
          <div className="metric-card"><div className="metric-top"><span>Needs attention</span><span className="metric-icon red"><CircleAlert size={17}/></span></div><div className="metric-value">{requests.filter(r => r.status === "attention").length.toString().padStart(2,"0")}</div><div className="metric-foot"><span>Manual review</span><span>Exceptions detected</span></div></div>
        </section>

        {showLedger && <section className="content-card ledger-card">
          <div className="table-heading">
            <div><h2>Posted ledger</h2><p>All posted business activity, including verified customer payments and sandbox wallet operations.</p></div>
            <div className="table-tools"><button className="secondary-button" onClick={refreshLedger} disabled={loadingLedger}><Activity size={15}/>{loadingLedger ? "Refreshing…" : "Refresh ledger"}</button></div>
          </div>
          {demoMode && <div className="sandbox-notice"><ShieldCheck size={16}/><span>Sign in to a Business account to view hosted ledger records. Demo data is not connected to the ledger.</span></div>}
          {!demoMode && ledgerEntries.length === 0 && <div className="empty-state">{loadingLedger ? "Loading posted journal entries…" : "No posted ledger transactions are linked to this account yet."}</div>}
          <div className="ledger-list">
            {ledgerEntries.map(item => <article className="ledger-transaction" key={item.id}>
              <div className="ledger-transaction-head">
                <div><b>{item.reference}</b><small>{item.description} · {item.postedAt ? new Date(item.postedAt).toLocaleString() : "Posting date unavailable"}</small></div>
                <span className={"badge " + (item.balanced ? "badge-paid" : "badge-attention")}>{item.balanced ? "Balanced · Posted" : "Review required"}</span>
              </div>
              <div className="ledger-lines">
                {item.entries.map((line,index) => <div className="ledger-line" key={item.id + "-" + index}>
                  <span><b>{line.accountCode}</b><small>{line.accountType}</small></span>
                  <span className="ledger-direction">{line.direction === "debit" ? "Debit" : "Credit"}</span>
                  <strong>{money(fromMinorUnits(line.amountMinor, item.currencyCode), item.currencyCode)}</strong>
                </div>)}
              </div>
              <div className="ledger-totals"><span>Debits <b>{money(fromMinorUnits(item.debitMinor, item.currencyCode), item.currencyCode)}</b></span><span>Credits <b>{money(fromMinorUnits(item.creditMinor, item.currencyCode), item.currencyCode)}</b></span></div>
            </article>)}
          </div>
        </section>}

        {showReconciliation && <section className="content-card">
          <div className="table-heading">
            <div><h2>Payment reconciliation</h2><p>Compare your Paystack sandbox payments with provider records and posted ledger entries.</p></div>
            <div className="table-tools">
              <button className="secondary-button" onClick={() => refreshReconciliation(false)} disabled={loadingReconciliation}><Activity size={15}/>Refresh</button>
              <button className="primary-button" onClick={() => refreshReconciliation(true)} disabled={runningReconciliation || demoMode}><ShieldCheck size={15}/>{runningReconciliation ? "Checking…" : reconciliationOffset ? "Run next batch" : "Run reconciliation"}</button>
            </div>
          </div>
          {demoMode && <div className="sandbox-notice"><ShieldCheck size={16}/><span>Sign in to run reconciliation against real Paystack sandbox records. Demo examples are not provider transactions.</span></div>}
          <div className="table-scroll"><table><thead><tr><th>PAYMENT REFERENCE</th><th>FINDING</th><th>LOCAL STATUS</th><th>PROVIDER STATUS</th><th>AMOUNT CHECK</th></tr></thead><tbody>
            {reconciliationItems.map(item => <tr key={item.id}>
              <td><b>{item.provider_reference || "Unlinked provider record"}</b><small>{item.provider_transaction_id || "No provider transaction ID"}</small></td>
              <td><span className={"badge " + (item.finding === "matched" ? "badge-paid" : "badge-attention")}>{item.finding.replaceAll("_", " ")}</span></td>
              <td>{item.local_status || "—"}</td>
              <td>{item.provider_status || "Unavailable"}</td>
              <td>{item.local_amount_minor == null ? "—" : `${item.local_amount_minor} ${item.local_currency_code || ""}`}{item.provider_amount_minor != null ? <small>Provider: {item.provider_amount_minor} {item.provider_currency_code || ""}</small> : null}</td>
            </tr>)}
            {reconciliationItems.length === 0 && <tr><td colSpan="5" className="empty-state">{loadingReconciliation ? "Loading reconciliation findings…" : "No reconciliation findings yet. Run a check to compare your Paystack sandbox payments."}</td></tr>}
          </tbody></table></div>
        </section>}

        <section className="content-card">
          <div className="table-heading"><div><h2>Payment requests</h2><p>Track, verify and manage incoming payments.</p></div></div>
          <div className="table-toolbar"><div className="tabs">{["Active","All requests","Verified","Pending","Needs review","Expired"].map(t => <button key={t} className={activeTab===t?"tab active-tab":"tab"} onClick={() => setActiveTab(t)}>{t}<span>{t==="All requests"?requests.length:t==="Active"?requests.filter(r=>!["expired","failed","cancelled"].includes(r.status)).length:t==="Verified"?requests.filter(r=>r.status==="paid").length:t==="Pending"?pendingCount:t==="Needs review"?requests.filter(r=>r.status==="attention").length:requests.filter(r=>r.status==="expired").length}</span></button>)}</div><div className="table-tools"><div className="search-box"><Search size={15}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search requests..."/></div></div></div>
          <div className="table-scroll request-table-scroll"><table className="request-table"><thead><tr><th>REQUEST</th><th>AMOUNT</th><th>NETWORK</th><th>STATUS</th><th>CREATED</th><th></th></tr></thead><tbody>
            {filtered.map(r => <tr key={r.id} onClick={() => setShowDetails(r.id)}><td data-label="Request"><div className="request-cell"><div className="request-avatar">{r.customer.slice(0,1)}</div><div><b>{r.customer}</b><small title={r.id}>{r.id.length > 18 ? r.id.slice(0,8) + "…" + r.id.slice(-6) : r.id}</small></div></div></td><td data-label="Amount"><b className="amount">{money(r.amount, r.currencyCode || "USD")} <small>{r.currencyCode ? "" : r.asset}</small></b></td><td data-label="Provider"><span className="network-tag"><span className={"network-dot "+r.network.toLowerCase()}/>{r.network}</span>{r.network !== "Paystack" && <small className="network-note">Digital-asset sandbox · no independent chain verification</small>}</td><td data-label="Status"><Badge status={r.status}/>{r.status === "attention" && <small className="review-reason">{r.lastCheck && r.lastCheck !== "Verification result stored" ? r.lastCheck : "Manual review required before fulfilment."}</small>}</td><td data-label="Created" className="date-cell">{r.created}</td><td data-label="Details"><button className="row-more" onClick={e=>{e.stopPropagation();setShowDetails(r.id)}}><MoreHorizontal size={18}/></button></td></tr>)}
            {filtered.length===0 && <tr><td colSpan="6" className="empty-state">{loadingRequests ? "Loading payment requests…" : "No payment requests match this view."}</td></tr>}
          </tbody></table></div>
          <div className="table-footer"><span>Showing <b>{filtered.length}</b> of <b>{requests.length}</b> requests</span></div>
        </section>

        <section className="bottom-grid">
          <div className="content-card network-card"><div className="small-card-heading"><div><h3>Network activity</h3><p>Sandbox request distribution</p></div></div><div className="network-list">{networkActivity.map(({name,count})=><div className="network-row" key={name}><span className={"network-dot "+name.toLowerCase()}/><b>{name}</b><div className="bar-track"><div className="bar-fill" style={{width:(count/Math.max(1,...networkActivity.map(n=>n.count))*100)+"%"}}/></div><span>{count}</span></div>)}</div></div>
          <div className="content-card activity-card"><div className="small-card-heading"><div><h3>Verification activity</h3><p>Recent sandbox events</p></div><span className="activity-label"><span className="live-dot"/>SANDBOX ACTIVITY</span></div>{recentVerificationActivity.length ? recentVerificationActivity.map(r=><div className="activity-item" key={r.id}><span className={"activity-icon "+(r.status === "paid" ? "success" : "warning")}>{r.status === "paid" ? <Check size={15}/> : <CircleAlert size={15}/>}</span><div><b>{r.fiatIntentId && r.status === "paid" ? "Paystack test payment verified" : "Sandbox payload · not independently verified"}</b><small>{r.customer} · {r.network}</small></div><time>{r.id}</time></div>) : <div className="empty-state">No verification events yet. Run a sandbox check to see activity here.</div>}</div>
        </section>
        <footer className="page-footer"><span>PAYBRIDGE <span>·</span> Payment verification, made clear.</span><span><ShieldCheck size={13}/> Sandbox environment — no real funds are transferred.</span></footer>
      </div>
    </main>

    {notice && <div className="toast"><CheckCircle2 size={17}/>{notice}<button onClick={()=>setNotice("")}><X size={15}/></button></div>}

    {showCreate && <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setShowCreate(false)}}><div className="modal"><div className="modal-header"><div><span className="eyebrow">NEW REQUEST</span><h2>Create payment request</h2><p>{form.paymentType === "fiat" ? "Create a provider-backed fiat sandbox checkout." : "Generate a digital-asset sandbox request."}</p></div><button className="icon-button" onClick={()=>setShowCreate(false)}><X size={19}/></button></div><form onSubmit={createRequest}><label>Payment type<select value={form.paymentType} onChange={e=>setForm({...form,paymentType:e.target.value})}><option value="crypto">Digital asset</option><option value="fiat">Fiat currency (Paystack sandbox)</option></select></label><label>Customer or business name<input required value={form.customer} onChange={e=>setForm({...form,customer:e.target.value})} placeholder="e.g. Acme Studio"/></label><label>Customer email {form.paymentType === "fiat" ? <span className="optional">REQUIRED</span> : <span className="optional">OPTIONAL</span>}<input type="email" required={form.paymentType === "fiat"} value={form.email} onChange={e=>setForm({...form,email:e.target.value})} placeholder="accounts@example.com"/></label><div className="form-row"><label>Amount ({form.paymentType === "fiat" ? form.currencyCode : "USD"})<input required type="number" min="0.01" step="0.01" value={form.amount} onChange={e=>setForm({...form,amount:e.target.value})} placeholder="250.00"/></label>{form.paymentType === "fiat" ? <label>Currency<select value={form.currencyCode} onChange={e=>setForm({...form,currencyCode:e.target.value})}><option>NGN</option><option>USD</option><option>GHS</option><option>KES</option><option>ZAR</option></select></label> : <label>Asset<select value={form.asset} onChange={e=>setForm({...form,asset:e.target.value})}><option>USDC</option><option>USDT</option></select></label>}</div>{form.paymentType !== "fiat" && <label>Network<select value={form.network} onChange={e=>setForm({...form,network:e.target.value})}><option>Base</option><option>Polygon</option><option>Ethereum</option><option>Arbitrum</option></select></label>}<label>Payment description <span className="optional">OPTIONAL</span><input value={form.note} onChange={e=>setForm({...form,note:e.target.value})} placeholder="What is this payment for?"/></label><div className="sandbox-notice"><ShieldCheck size={16}/><span>{form.paymentType === "fiat" ? "Paystack test mode only. Provider checkout must be configured with a test secret; no live funds are processed." : "This creates a sandbox request only. No wallet connection or real payment is involved."}</span></div><div className="modal-actions"><button type="button" className="secondary-button" onClick={()=>setShowCreate(false)}>Cancel</button><button type="submit" className="primary-button"><Plus size={16}/>Create request</button></div></form></div></div>}

    {showVerify && <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setShowVerify(null)}}><div className="modal compact-modal"><div className="modal-header"><div><span className="eyebrow">{requests.find(r=>r.id===showVerify)?.fiatIntentId ? "PROVIDER VERIFICATION" : "SANDBOX SIMULATOR"}</span><h2>{requests.find(r=>r.id===showVerify)?.fiatIntentId ? "Check provider payment status" : "Review sandbox payload"}</h2><p>{requests.find(r=>r.id===showVerify)?.fiatIntentId ? "PAYBRIDGE will query Paystack and compare the exact reference, currency and amount." : "Choose a payload to test matching checks; it cannot prove an on-chain payment."}</p></div><button className="icon-button" onClick={()=>setShowVerify(null)}><X size={19}/></button></div><div className="request-summary"><b>{requests.find(r=>r.id===showVerify)?.customer}</b><span>{money(requests.find(r=>r.id===showVerify)?.amount||0, requests.find(r=>r.id===showVerify)?.currencyCode || "USD")} {requests.find(r=>r.id===showVerify)?.asset} · {requests.find(r=>r.id===showVerify)?.network}</span><small>Reference: {requests.find(r=>r.id===showVerify)?.reference}</small></div>{!requests.find(r=>r.id===showVerify)?.fiatIntentId && <label>Test scenario<select value={scenario} onChange={e=>setScenario(e.target.value)}><option value="match">Matching payload — still needs independent verification</option><option value="underpay">Underpayment — should be flagged</option><option value="overpay">Overpayment — should be flagged</option><option value="wrong-network">Wrong network — should be flagged</option><option value="duplicate">Duplicate event — should be flagged</option><option value="wrong-asset">Wrong asset — should be flagged</option><option value="wrong-reference">Wrong payment reference — should be flagged</option><option value="wrong-destination">Wrong destination — should be flagged</option></select></label>}<div className="sandbox-notice"><ShieldCheck size={16}/><span>{requests.find(r=>r.id===showVerify)?.fiatIntentId ? "Provider API check in sandbox mode. PAYBRIDGE will not trust the browser redirect as proof of payment." : "Simulated event only. This does not query a blockchain or move funds."}</span></div><div className="modal-actions"><button className="secondary-button" onClick={()=>setShowVerify(null)}>Cancel</button><button className="primary-button" onClick={runVerification}><Zap size={16}/>{requests.find(r=>r.id===showVerify)?.fiatIntentId ? "Verify with Paystack" : "Run verification"}</button></div></div></div>}

    {showDetails && (()=>{const r=requests.find(x=>x.id===showDetails);if(!r)return null;return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setShowDetails(null)}}><div className="modal details-modal"><div className="modal-header"><div><span className="eyebrow">PAYMENT REQUEST</span><h2>{r.id}</h2><p>Created {r.created.toLowerCase()}</p></div><button className="icon-button" onClick={()=>setShowDetails(null)}><X size={19}/></button></div><div className="detail-amount">{money(r.amount, r.currencyCode || "USD")} <span>{r.currencyCode ? "" : r.asset}</span></div><Badge status={r.status}/><div className="verification-trail"><div className="verification-step is-done"><i/><span><b>Payment request created</b><small>{r.created}</small></span></div><div className={"verification-step " + (r.fiatIntentId ? "is-done" : "is-muted")}><i/><span><b>{r.fiatIntentId ? "Paystack sandbox checkout" : "No Paystack checkout attached"}</b><small>{r.fiatIntentId ? "Provider-backed sandbox checkout" : "This is a digital-asset sandbox request, not a Paystack payment."}</small></span></div><div className={"verification-step " + (r.status === "paid" ? "is-done" : r.status === "attention" ? "is-review" : "is-pending")}><i/><span><b>Provider verification</b><small>{r.lastCheck || "Awaiting provider confirmation."}</small></span></div></div><div className="detail-list"><div><span>Customer</span><b>{r.customer}</b></div><div><span>Email</span><b>{r.email||"Not provided"}</b></div><div><span>Network</span><b>{r.network}</b></div><div><span>Payment reference</span><b>{r.reference}</b></div>{r.paymentUrl&&<div><span>PAYBRIDGE payment link</span><b className="payment-link-value">{r.paymentUrl}</b></div>}<div><span>Transaction reference</span><b>{r.tx}</b></div><div><span>Description</span><b>{r.note||"—"}</b></div>{r.lastCheck&&<div><span>Last verification</span><b>{r.lastCheck}</b></div>}</div><div className="detail-actions">{r.checkoutUrl&&r.checkoutUrl.startsWith("https://checkout.paystack.com/")&&<a className="primary-button" href={r.checkoutUrl}><ExternalLink size={15}/>Continue to Paystack checkout</a>}{r.paymentUrl&&<><button className="secondary-button" onClick={()=>copyText(r.paymentUrl)}><Copy size={15}/>Copy payment link</button><a className="secondary-button" href={"https://wa.me/?text="+encodeURIComponent("Please complete your payment securely through PAYBRIDGE: "+r.paymentUrl)} target="_blank" rel="noreferrer"><ExternalLink size={15}/>Share link</a></>}<button className="secondary-button" onClick={()=>copyText(r.reference)}><Copy size={15}/>Copy reference</button>{r.status!=="paid"&&!["expired","failed","cancelled"].includes(r.status)&&<button className="primary-button" onClick={()=>{setShowDetails(null);setShowVerify(r.id);setScenario("match")}}><ShieldCheck size={16}/>{r.fiatIntentId ? "Verify provider payment" : "Run sandbox check"}</button>}</div></div></div>})()}
  </div>;
}

export default App;
