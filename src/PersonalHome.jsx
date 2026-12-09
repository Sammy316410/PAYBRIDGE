import { useState } from "react";
import { Copy, Eye, EyeOff, LogOut, ShieldCheck, UserRound } from "lucide-react";
import "./personal-home.css";
export default function PersonalHome({user,profile,onSignOut}) {
 const [copied,setCopied]=useState(false),[visible,setVisible]=useState(true);
 async function copyNumber(){try{await navigator.clipboard.writeText(profile.account_number);setCopied(true);}catch{setCopied(false);}}
 const label=user?.user_metadata?.full_name||user?.email?.split("@")[0]||"Personal user";
 return <main className="personal-home"><header className="personal-header"><div className="personal-brand"><span>↙</span> paybridge</div><div className="personal-actions"><span className="personal-sandbox">SANDBOX</span><button onClick={onSignOut}><LogOut size={16}/> Sign out</button></div></header>
 <section className="personal-content"><div className="personal-kicker"><UserRound size={14}/> PERSONAL ACCOUNT</div><h1>Welcome, {label}</h1><p className="personal-intro">Your personal payment space, separate from business collections.</p>
 <section className="personal-account-card"><div className="personal-card-top"><span>YOUR PAYBRIDGE ACCOUNT NUMBER</span><ShieldCheck size={18}/></div><div className="personal-number">{visible?profile.account_number:"•••• •••• ••••"}</div><div className="personal-card-bottom"><span>Personal sandbox identifier · Not a bank account</span><div><button onClick={()=>setVisible(v=>!v)} aria-label="Toggle account number visibility">{visible?<Eye size={16}/>:<EyeOff size={16}/>}</button><button onClick={copyNumber}><Copy size={15}/>{copied?"Copied":"Copy"}</button></div></div></section>
 <section className="personal-empty"><div className="personal-empty-icon"><UserRound size={22}/></div><h2>Your personal dashboard</h2><p>Your personal account is set up. Personal wallet and transfer features will appear here after their backend services are ready. No real balance or money movement is enabled.</p></section>
 <footer className="personal-foot"><ShieldCheck size={14}/> PAYBRIDGE sandbox · No real funds are held or transferred.</footer></section></main>;
}