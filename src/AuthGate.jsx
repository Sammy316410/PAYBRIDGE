import { useEffect, useState } from "react";
import Shell from "./Shell.jsx";
import PersonalHome from "./PersonalHome.jsx";
import { getCurrentUser, resendConfirmation, signIn, signOut, signUp, verifySignupOtp } from "./lib/auth-api.js";
import { ensureAccountProfile, getAccountProfile } from "./lib/payments-api.js";
import "./auth.css";
export default function AuthGate() {
 const [session,setSession]=useState(null),[user,setUser]=useState(null),[profile,setProfile]=useState(null);
 const [demoMode,setDemoMode]=useState(false),[checking,setChecking]=useState(true),[mode,setMode]=useState("signin");
 const [loginType,setLoginType]=useState("business"),[signupType,setSignupType]=useState("business");
 const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[businessName,setBusinessName]=useState(""),[verificationCode,setVerificationCode]=useState(""),[awaitingConfirmation,setAwaitingConfirmation]=useState(false);
 const [loading,setLoading]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState(""),[canResend,setCanResend]=useState(false),[resending,setResending]=useState(false);
 useEffect(()=>{let active=true;getCurrentUser().then(async result=>{if(!active||!result)return;const p=await getAccountProfile(result.session.access_token,result.user);const ready=p||await ensureAccountProfile(result.session.access_token,result.user,result.user?.user_metadata?.account_type||"business",result.user?.user_metadata?.business_name);if(active){setSession(result.session);setUser(result.user);setProfile(ready);}}).catch(err=>{if(active)setError(err instanceof Error?err.message:"Could not complete email confirmation.");}).finally(()=>{if(active)setChecking(false);});return()=>{active=false;};},[]);
 async function submit(e){e.preventDefault();setError("");setMessage("");if(!email.trim()||!password){setError("Enter your email and password.");return;}const type=mode==="signup"?signupType:loginType;if(mode==="signup"&&type==="business"&&!businessName.trim()){setError("Enter your business name.");return;}setLoading(true);try{if(mode==="signup"){const r=await signUp(email,password,type,businessName);if(r.session){const p=await ensureAccountProfile(r.session.access_token,r.user,type,businessName);setSession(r.session);setUser(r.user);setProfile(p);}else{setAwaitingConfirmation(true);setCanResend(true);setVerificationCode("");setMessage("We sent a verification code to your email. Enter it below to activate your account.");}}else{const r=await signIn(email,password);const p=await getAccountProfile(r.session.access_token,r.user);const actual=p?.account_type||r.user?.user_metadata?.account_type||"business";if(actual!==type){await signOut();throw new Error("This is a "+actual+" account. Please use the "+(actual==="personal"?"Personal":"Business")+" login.");}const ready=p||await ensureAccountProfile(r.session.access_token,r.user,actual,r.user?.user_metadata?.business_name);setSession(r.session);setUser(r.user);setProfile(ready);}}catch(err){if(mode==="signup")setCanResend(true);setError(err instanceof Error?err.message:"Authentication failed. Please try again.");}finally{setLoading(false);}}
 async function verifyCode(e){e.preventDefault();setError("");setMessage("");setLoading(true);try{const r=await verifySignupOtp(email,verificationCode);const p=await ensureAccountProfile(r.session.access_token,r.user,signupType,businessName);setSession(r.session);setUser(r.user);setProfile(p);}catch(err){setError(err instanceof Error?err.message:"Email verification failed. Please try again.");}finally{setLoading(false);}}
 async function resend(){setError("");setMessage("");setResending(true);try{await resendConfirmation(email);setAwaitingConfirmation(true);setMessage("A fresh verification code has been sent. Check your inbox and spam folder.");}catch(e){setError(e.message||"Could not request another confirmation email.");}finally{setResending(false);}}
 async function logout(){await signOut();setSession(null);setUser(null);setProfile(null);setMode("signin");}
 if(checking)return <div className="auth-loading"><div className="auth-spinner"/>Checking secure workspace…</div>;
 if(session&&user&&profile?.account_type==="personal")return <PersonalHome user={user} profile={profile} accessToken={session.access_token} onSignOut={logout}/>;
 if(session&&user&&profile)return <Shell session={session} user={user} profile={profile} onSignOut={logout}/>;
 const params=new URLSearchParams(window.location.search);if(params.has("reference")||params.has("trxref"))return <main className={"auth-shell auth-"+(mode==="signup"?signupType:loginType)}><section className="auth-panel"><h1>Back from checkout</h1><p className="auth-intro">This page does not confirm payment. The seller checks payment with the provider.</p></section></main>;
 if(demoMode)return <Shell demoMode onExitDemo={()=>setDemoMode(false)}/>;
 return <main className={"auth-shell auth-"+(mode==="signup"?signupType:loginType)}><section className="auth-panel">
 <div className="auth-brand"><span className="auth-brand-mark">↙</span><span>paybridge</span></div>
 <div className="auth-eyebrow">{mode==="signup"?"GET STARTED WITH PAYBRIDGE":loginType==="personal"?"YOUR MONEY, YOUR WAY":"POWER YOUR BUSINESS PAYMENTS"}</div>
 <h1>{mode==="signup"?"Create your PAYBRIDGE account":loginType==="personal"?"Welcome back":"Welcome back, business"}</h1>
 <p className="auth-intro">{mode==="signup"?"Choose the experience that fits how you use PAYBRIDGE.":loginType==="personal"?"Sign in to your personal space to view your account and activity.":"Sign in to manage collections, payment requests and business activity."}</p>
 {mode==="signin"&&<div className="auth-account-choices" aria-label="Choose account type">
 <button type="button" className={"auth-choice "+(loginType==="personal"?"selected":"")} onClick={()=>{setLoginType("personal");setError("");}}>
 <span className="auth-choice-icon">✦</span><span className="auth-choice-copy"><strong>Personal</strong><small>For everyday payments and your personal account</small></span><span className="auth-choice-arrow">→</span>
 </button>
 <button type="button" className={"auth-choice "+(loginType==="business"?"selected":"")} onClick={()=>{setLoginType("business");setError("");}}>
 <span className="auth-choice-icon">▦</span><span className="auth-choice-copy"><strong>Business</strong><small>For merchants, teams and payment operations</small></span><span className="auth-choice-arrow">→</span>
 </button></div>}
 <form className="auth-form" onSubmit={mode==="signup"&&awaitingConfirmation?verifyCode:submit}>
 {mode==="signup"&&awaitingConfirmation?<>
 <label>Email address<input type="email" value={email} readOnly autoComplete="email"/></label>
 <label>Verification code<input type="text" value={verificationCode} onChange={e=>setVerificationCode(e.target.value.replace(/\\D/g,"").slice(0,8))} placeholder="Enter the code from your email" inputMode="numeric" autoComplete="one-time-code" maxLength={8} required/></label>
 </>:<>
 {mode==="signup"&&<fieldset className="auth-type-field"><legend>Choose your account</legend>
 <label className={signupType==="personal"?"selected":""}><input type="radio" name="accountType" checked={signupType==="personal"} onChange={()=>setSignupType("personal")}/><span className="auth-choice-icon">✦</span><span><strong>Personal</strong><small>For your own payments and account activity</small></span></label>
 <label className={signupType==="business"?"selected":""}><input type="radio" name="accountType" checked={signupType==="business"} onChange={()=>setSignupType("business")}/><span className="auth-choice-icon">▦</span><span><strong>Business</strong><small>For accepting and managing customer payments</small></span></label></fieldset>}
 {mode==="signup"&&signupType==="business"&&<label>Business name<input value={businessName} onChange={e=>setBusinessName(e.target.value)} placeholder="Your business" autoComplete="organization"/></label>}
 <label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required/></label>
 <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password" autoComplete={mode==="signup"?"new-password":"current-password"} required/></label>
 </>}
 {error&&<div className="auth-alert auth-error" role="alert">{error}</div>}{message&&<div className="auth-alert auth-message" role="status">{message}</div>}
 {canResend&&mode==="signup"&&<button type="button" className="auth-demo-button" onClick={resend} disabled={resending||!email.trim()}>{resending?"Sending code…":"Resend verification code"}</button>}
 <button className="auth-submit" type="submit" disabled={loading}>{loading?"Please wait…":mode==="signup"&&awaitingConfirmation?"Verify email":mode==="signup"?"Create account":"Sign in"}</button>
 {mode==="signup"&&awaitingConfirmation&&<button type="button" className="auth-demo-button" onClick={()=>{setAwaitingConfirmation(false);setVerificationCode("");setError("");setMessage("");}}>Change email or account details</button>}
 </form>
 <div className="auth-switch">{mode==="signup"?"Already registered?":"New to PAYBRIDGE?"}<button type="button" onClick={()=>{setMode(mode==="signup"?"signin":"signup");setError("");setMessage("");setCanResend(false);setAwaitingConfirmation(false);setVerificationCode("");}}>{mode==="signup"?"Sign in":"Create an account"}</button></div>
 <button type="button" className="auth-demo-button" onClick={()=>setDemoMode(true)}>Back to the demo</button>
 <div className="auth-footnote"><span className="auth-live-dot"/>Sandbox environment · No real funds are moved</div>
 </section></main>;
}