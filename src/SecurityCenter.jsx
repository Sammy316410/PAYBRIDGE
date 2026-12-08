import { useState } from "react";
import { ShieldCheck, Fingerprint, Globe2, LockKeyhole, Smartphone, AlertTriangle, CheckCircle2, X } from "lucide-react";
import "./security-center.css";

const countryPolicies = {
  NG: {
    name: "Nigeria", currency: "NGN", symbol: "₦",
    method: "BVN-based verification",
    steps: ["BVN identity lookup through an authorised provider", "Face match and liveness check", "Name and date-of-birth consistency review"],
    note: "Nigerian live onboarding must follow applicable CBN requirements and the authorised partner's KYC tier rules."
  },
  GH: {
    name: "Ghana", currency: "GHS", symbol: "GH₵",
    method: "Ghana Card verification",
    steps: ["Ghana Card identity verification", "Biometric or liveness check where required", "Identity record consistency review"],
    note: "Ghana onboarding must use an approved identity-verification route and comply with local financial-sector requirements."
  },
  US: {
    name: "United States", currency: "USD", symbol: "$",
    method: "US identity verification",
    steps: ["SSN or permitted alternative identity information", "Government ID or trusted data-source checks where required", "Identity and address consistency review"],
    note: "SSN is not the only possible US verification method. Requirements depend on the regulated partner and product."
  }
};

export default function SecurityCenter({ open, onClose }) {
  const [country, setCountry] = useState("NG");
  const [kycStatus, setKycStatus] = useState("Not started");
  const [pinPreview, setPinPreview] = useState(false);
  const [deviceAlerts, setDeviceAlerts] = useState(true);
  const [fraudMonitoring, setFraudMonitoring] = useState(true);
  if (!open) return null;
  const policy = countryPolicies[country];

  return (
    <div className="sc-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="sc-panel" role="dialog" aria-modal="true" aria-labelledby="sc-title">
        <header className="sc-header">
          <div><span className="sc-kicker">PAYBRIDGE TRUST CENTRE · SANDBOX</span><h2 id="sc-title">Identity & security</h2><p>See how account protection is designed across supported markets.</p></div>
          <button className="sc-close" onClick={onClose} aria-label="Close security centre"><X size={19}/></button>
        </header>

        <section className="sc-account">
          <div className="sc-account-icon"><Globe2 size={20}/></div>
          <div><span>DEMO GLOBAL ACCOUNT NUMBER</span><strong>555 644 3877</strong><small>Illustrative only · Not an assigned or transferable account number</small></div>
          <span className="sc-status">DEMO</span>
        </section>

        <section className="sc-section">
          <div className="sc-section-heading"><div><h3>Country-specific identity checks</h3><p>Choose a market to preview its verification journey.</p></div><Fingerprint size={20}/></div>
          <label className="sc-label">Verification country
            <select value={country} onChange={event => { setCountry(event.target.value); setKycStatus("Not started"); }}>
              <option value="NG">Nigeria</option><option value="GH">Ghana</option><option value="US">United States</option>
            </select>
          </label>
          <div className="sc-policy">
            <div className="sc-policy-title"><strong>{policy.name}</strong><span>{policy.currency} · {policy.method}</span></div>
            <ol>{policy.steps.map(step => <li key={step}>{step}</li>)}</ol>
            <p>{policy.note}</p>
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
          <div className="sc-control-row"><div className="sc-control-icon"><LockKeyhole size={17}/></div><div><strong>Separate payment PIN</strong><small>{pinPreview ? "Demo setup preview enabled" : "Separate from the login credential"}</small></div><button className={pinPreview ? "sc-toggle on" : "sc-toggle"} onClick={() => setPinPreview(value => !value)}>{pinPreview ? "Preview on" : "Preview"}</button></div>
          <div className="sc-control-row"><div className="sc-control-icon"><Smartphone size={17}/></div><div><strong>New-device alerts</strong><small>Notify users about unfamiliar sign-ins</small></div><button className={deviceAlerts ? "sc-toggle on" : "sc-toggle"} onClick={() => setDeviceAlerts(value => !value)}>{deviceAlerts ? "On" : "Off"}</button></div>
          <div className="sc-control-row"><div className="sc-control-icon"><ShieldCheck size={17}/></div><div><strong>Fraud monitoring</strong><small>Risk checks, velocity limits and review flags</small></div><button className={fraudMonitoring ? "sc-toggle on" : "sc-toggle"} onClick={() => setFraudMonitoring(value => !value)}>{fraudMonitoring ? "On" : "Off"}</button></div>
          <small className="sc-disclaimer">These are interactive security-policy previews, not live authentication, PIN storage, device monitoring or fraud detection controls.</small>
        </section>
      </section>
    </div>
  );
}
