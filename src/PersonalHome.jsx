import { useState } from "react";
import {
  Activity, ArrowDownLeft, ArrowUpRight, Bell, Check, ChevronRight,
  CircleHelp, Copy, CreditCard, Eye, EyeOff, Gift, Home, LogOut,
  Plus, QrCode, ShieldCheck, Sparkles, UserRound, Wallet
} from "lucide-react";
import "./personal-home.css";

export default function PersonalHome({ user, profile, onSignOut }) {
  const [copied, setCopied] = useState(false);
  const [visible, setVisible] = useState(true);
  const [activeTab, setActiveTab] = useState("home");
  const [notice, setNotice] = useState("");

  const label = user?.user_metadata?.full_name || user?.email?.split("@")[0] || "there";
  const accountNumber = profile?.account_number || "Not available";

  async function copyNumber() {
    try {
      await navigator.clipboard.writeText(accountNumber);
      setCopied(true);
      setNotice("Your PAYBRIDGE account ID has been copied.");
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setNotice("Copy isn't available in this browser. You can select the account ID instead.");
    }
  }

  const comingSoon = (feature) => setNotice(feature + " is coming soon. Your account is currently in sandbox mode.");

  return (
    <main className="personal-home">
      <header className="personal-header">
        <a className="personal-brand" href="#home" onClick={() => setActiveTab("home")} aria-label="PAYBRIDGE home">
          <span className="personal-brand-mark"><ArrowDownLeft size={21}/></span>
          <span>paybridge</span>
          <span className="personal-brand-tag">PERSONAL</span>
        </a>
        <div className="personal-header-actions">
          <span className="personal-sandbox"><span/> SANDBOX</span>
          <button className="personal-icon-button" aria-label="Help" onClick={() => comingSoon("Help centre")}><CircleHelp size={19}/></button>
          <button className="personal-signout" onClick={onSignOut}><LogOut size={16}/> <span>Sign out</span></button>
        </div>
      </header>

      <div className="personal-layout">
        <aside className="personal-sidebar" aria-label="Personal navigation">
          <div className="personal-profile">
            <div className="personal-avatar"><UserRound size={22}/></div>
            <div><strong>{label}</strong><small>Personal account</small></div>
          </div>
          <nav className="personal-side-nav">
            <button className={activeTab === "home" ? "active" : ""} onClick={() => setActiveTab("home")}><Home size={18}/> Home</button>
            <button className={activeTab === "activity" ? "active" : ""} onClick={() => setActiveTab("activity")}><Activity size={18}/> Activity</button>
            <button className={activeTab === "help" ? "active" : ""} onClick={() => setActiveTab("help")}><CircleHelp size={18}/> Help & support</button>
          </nav>
          <div className="personal-side-note"><ShieldCheck size={17}/><span>Your account is protected. PAYBRIDGE will always show you clearly when a feature is in sandbox mode.</span></div>
        </aside>

        <section className="personal-main" id="home">
          <div className="personal-welcome">
            <div>
              <div className="personal-eyebrow"><Sparkles size={15}/> YOUR PERSONAL SPACE</div>
              <h1>{activeTab === "home" ? <>Good day, {label} <span>✦</span></> : activeTab === "activity" ? "Your activity" : "We're here to help"}</h1>
              <p>{activeTab === "home" ? "A simpler way to stay on top of your money." : activeTab === "activity" ? "Keep track of what happens in your personal account." : "Find your way around PAYBRIDGE with clear, friendly guidance."}</p>
            </div>
            <div className="personal-welcome-art" aria-hidden="true"><div className="personal-art-orbit orbit-one"/><div className="personal-art-orbit orbit-two"/><div className="personal-art-star">✦</div><div className="personal-art-dot"/></div>
          </div>

          {activeTab === "home" && <>
            <section className="personal-account-card">
              <div className="personal-card-heading"><span><ShieldCheck size={17}/> YOUR PAYBRIDGE ACCOUNT ID</span><span className="personal-card-label">PERSONAL</span></div>
              <div className="personal-card-number">{visible ? accountNumber : "•••• •••• ••••"}</div>
              <div className="personal-card-footer">
                <span>Use this ID to identify your PAYBRIDGE account</span>
                <div className="personal-card-controls">
                  <button onClick={() => setVisible(v => !v)} aria-label={visible ? "Hide account ID" : "Show account ID"}>{visible ? <Eye size={17}/> : <EyeOff size={17}/>}<span>{visible ? "Hide" : "Show"}</span></button>
                  <button onClick={copyNumber}>{copied ? <Check size={17}/> : <Copy size={17}/>}<span>{copied ? "Copied" : "Copy ID"}</span></button>
                </div>
              </div>
              <div className="personal-card-sparkle">✦</div>
            </section>

            <div className="personal-section-heading"><div><h2>What would you like to do?</h2><p>Everyday actions, made simple.</p></div></div>
            <section className="personal-quick-actions" aria-label="Personal actions">
              <button className="personal-action" onClick={() => comingSoon("Send money")}><span className="action-icon action-blue"><ArrowUpRight size={22}/></span><strong>Send money</strong><small>To someone</small><em>Coming soon</em></button>
              <button className="personal-action" onClick={() => comingSoon("Request money")}><span className="action-icon action-violet"><ArrowDownLeft size={22}/></span><strong>Request money</strong><small>Ask to be paid</small><em>Coming soon</em></button>
              <button className="personal-action" onClick={() => comingSoon("Pay bills")}><span className="action-icon action-orange"><CreditCard size={22}/></span><strong>Pay bills</strong><small>Everyday payments</small><em>Coming soon</em></button>
              <button className="personal-action" onClick={() => comingSoon("Gift cards")}><span className="action-icon action-pink"><Gift size={22}/></span><strong>Gift cards</strong><small>Send a little joy</small><em>Coming soon</em></button>
            </section>

            <section className="personal-lower-grid">
              <div className="personal-panel personal-activity-panel">
                <div className="personal-panel-heading"><div><h2>Recent activity</h2><p>Your latest personal account updates</p></div><button onClick={() => setActiveTab("activity")}>See all <ChevronRight size={16}/></button></div>
                <div className="personal-empty-activity"><span className="personal-empty-icon"><Activity size={23}/></span><strong>No activity yet</strong><p>When you start using personal payment features, your activity will appear here.</p></div>
              </div>
              <div className="personal-panel personal-safety-panel">
                <span className="personal-safety-icon"><ShieldCheck size={22}/></span>
                <h2>Your money. Your control.</h2>
                <p>We’ll make it clear what’s happening at every step. You’ll always see when a payment feature is ready to use.</p>
                <button onClick={() => setActiveTab("help")}>How PAYBRIDGE works <ChevronRight size={16}/></button>
              </div>
            </section>
          </>}

          {activeTab === "activity" && <section className="personal-panel personal-tab-panel"><div className="personal-empty-activity"><span className="personal-empty-icon"><Activity size={23}/></span><strong>No activity to show yet</strong><p>Your personal account history will appear here when personal payment services become available.</p></div></section>}
          {activeTab === "help" && <section className="personal-panel personal-tab-panel"><div className="personal-help-card"><span className="personal-empty-icon"><CircleHelp size={23}/></span><h2>Welcome to your personal account</h2><p>Your PAYBRIDGE personal account is active for account identification and preview. Sending, receiving and bill payment features are not live yet. No real balance or money movement is enabled.</p><div className="personal-help-status"><ShieldCheck size={17}/> Sandbox mode · No real funds are moved</div></div></section>}

          <footer className="personal-foot"><ShieldCheck size={16}/><span><strong>You're in the PAYBRIDGE sandbox.</strong> No real funds are held or transferred.</span></footer>
        </section>
      </div>

      <nav className="personal-mobile-nav" aria-label="Mobile navigation">
        <button className={activeTab === "home" ? "active" : ""} onClick={() => setActiveTab("home")}><Home size={20}/><span>Home</span></button>
        <button className={activeTab === "activity" ? "active" : ""} onClick={() => setActiveTab("activity")}><Activity size={20}/><span>Activity</span></button>
        <button className={activeTab === "help" ? "active" : ""} onClick={() => setActiveTab("help")}><CircleHelp size={20}/><span>Help</span></button>
      </nav>
      {notice && <div className="personal-toast" role="status">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss">×</button></div>}
    </main>
  );
}
