import { useState } from "react";
import { ShieldCheck, Fingerprint, Globe2, LockKeyhole, Smartphone, AlertTriangle, CheckCircle2, X } from "lucide-react";
import "./security-center.css";
import { generateDemoGlobalAccountNumber, getMarketProfile } from "./lib/global-profile.js";

export default function SecurityCenter({ open, onClose, demoPinConfigured = false, onSetDemoPin }) {
  const [country, setCountry] = useState("NG");
  const [accountType, setAccountType] = useState("individual");
  const [demoAccountNumber] = useState(() => generateDemoGlobalAccountNumber());
  const [kycStatus, setKycStatus] = useState("Not started");
  const [pinEntry, setPinEntry] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [pinMessage, setPinMessage] = useState("");
  const [deviceAlerts, setDeviceAlerts] = useState(true);
  const [fraudMonitoring, setFraudMonitoring] = useState(true);
  if (!open) return null;
  const policy = getMarketProfile(country);
  const verificationMethod = accountType === "business" ? "Business verification (KYB)" : policy.verificationMethod;
  const verificationSteps = accountType === "business"
    ? ["Business registration and legal-entity record checks","Beneficial-owner identity and control checks","Authorised representative verification"]
    : policy.verificationSteps;

  return (
    <div className="sc-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="sc-panel" role="dialog" aria-modal="true" aria-labelledby="sc-title">
        <header className="sc-header">
          <div><span className="sc-kicker">PAYBRIDGE TRUST CENTRE · SANDBOX</span><h2 id="sc-title">Identity & security</h2><p>See how account protection is designed across supported markets.</p></div>
          <button className="sc-close" onClick={onClose} aria-label="Close security centre"><X size={19}/></button>
        </header>

        <section className="sc-account">
          <div className="sc-account-icon"><Globe2 size={20}/></div>
          <div><span>DEMO GLOBAL ACCOUNT NUMBER</span><strong>{demoAccountNumber.replace(/(\d{3})(\d{3})(\d{4})/, "$1 $2 $3")}</strong><small>Random demo identifier only · Not assigned, reserved or transferable</small></div>
          <span className="sc-status">DEMO</span>
        </section>

        <section className="sc-section">
          <div className="sc-section-heading"><div><h3>Country-specific identity checks</h3><p>Choose a market to preview its verification journey.</p></div><Fingerprint size={20}/></div>
          <label className="sc-label">Account verification type
            <select value={accountType} onChange={event => { setAccountType(event.target.value); setKycStatus("Not started"); }}>
              <option value="individual">Individual account · KYC</option><option value="business">Business account · KYB</option>
            </select>
          </label>
          <label className="sc-label">Preview market (simulated travel)
            <select value={country} onChange={event => { setCountry(event.target.value); setKycStatus("Not started"); }}>
              <option value="NG">Nigeria</option><option value="GH">Ghana</option><option value="US">United States</option>
            </select>
          </label>
          <div className="sc-policy">
            <div className="sc-policy-title"><strong>{policy.countryName}</strong><span>{policy.currencyCode} · {verificationMethod}</span></div>
            <ol>{verificationSteps.map(step => <li key={step}>{step}</li>)}</ol>
            <p>{policy.complianceNote}</p>
          </div>
          <div className="sc-kyc-footer">
            <span className={kycStatus === "Demo passed" ? "sc-pass" : "sc-pending"}>{kycStatus === "Demo passed" ? <CheckCircle2 size={15}/> : <AlertTriangle size={15}/>} {kycStatus}</span>
            <button onClick={() => setKycStatus("Demo passed")}>Run demo verification</button>
          </div>
          <small className="sc-disclaimer">Simulation only. No BVN, NIN, SSN, Ghana Card number, document or biometric data is collected or checked.</small>
        </section>

        <section className="sc-section">
          <div className="sc-section-heading"><div><h3>Account protection</h3><p>Separate account access from payment authorisation.</p></div><ShieldCheck size={20}/></div>
          <div className="sc-control-row"><div className="sc-control-icon"><LockKeyhole size={17}/></div><div><strong>Login protection</strong><small>Password/passkey and session controls</small></div><span className="sc-enabled">Core</span></div>
          <div className="sc-control-row"><div className="sc-control-icon"><LockKeyhole size={17}/></div><div><strong>Separate payment PIN</strong><small>{demoPinConfigured ? "A session-only demo PIN is set" : "Create a six-digit PIN for checkout testing"}</small></div><span className={demoPinConfigured ? "sc-enabled" : "sc-pending"}>{demoPinConfigured ? "Set" : "Not set"}</span></div>
          <div className="sc-pin-setup">
            <label className="sc-label">New six-digit demo PIN<input inputMode="numeric" autoComplete="off" maxLength={6} value={pinEntry} onChange={event => { setPinEntry(event.target.value.replace(/\D/g, "").slice(0,6)); setPinMessage(""); }} placeholder="Enter 6 digits" /></label>
            <label className="sc-label">Confirm demo PIN<input inputMode="numeric" autoComplete="off" maxLength={6} value={pinConfirm} onChange={event => { setPinConfirm(event.target.value.replace(/\D/g, "").slice(0,6)); setPinMessage(""); }} placeholder="Re-enter 6 digits" /></label>
            {pinMessage && <p className="sc-pin-message" role="status">{pinMessage}</p>}
            <button className="sc-pin-save" onClick={() => { if (!/^\d{6}$/.test(pinEntry)) { setPinMessage("Enter exactly six digits."); return; } if (pinEntry !== pinConfirm) { setPinMessage("The PIN entries do not match."); return; } onSetDemoPin?.(pinEntry); setPinEntry(""); setPinConfirm(""); setPinMessage("Demo PIN set for this session. It will reset when you leave or reload."); }}>Save demo PIN</button>
            {demoPinConfigured && <button className="sc-pin-reset" onClick={() => { onSetDemoPin?.(""); setPinEntry(""); setPinConfirm(""); setPinMessage("Demo PIN cleared."); }}>Clear demo PIN</button>}
          </div>
          <div className="sc-control-row"><div className="sc-control-icon"><Smartphone size={17}/></div><div><strong>New-device alerts</strong><small>Notify users about unfamiliar sign-ins</small></div><button className={deviceAlerts ? "sc-toggle on" : "sc-toggle"} onClick={() => setDeviceAlerts(value => !value)}>{deviceAlerts ? "On" : "Off"}</button></div>
          <div className="sc-control-row"><div className="sc-control-icon"><ShieldCheck size={17}/></div><div><strong>Fraud monitoring</strong><small>Risk checks, velocity limits and review flags</small></div><button className={fraudMonitoring ? "sc-toggle on" : "sc-toggle"} onClick={() => setFraudMonitoring(value => !value)}>{fraudMonitoring ? "On" : "Off"}</button></div>
          <small className="sc-disclaimer">This is a session-only checkout demonstration. The PIN is held in browser memory, is not stored securely or sent to a server, and is not suitable for real payments.</small>
        </section>
      </section>
    </div>
  );
}
