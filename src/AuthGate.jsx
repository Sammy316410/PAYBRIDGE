import { useEffect, useState } from "react";
import Shell from "./Shell.jsx";
import PersonalHome from "./PersonalHome.jsx";
import { getCurrentUser, resendConfirmation, signIn, signOut, signUp, verifySignupOtp, requestPasswordReset, updatePassword } from "./lib/auth-api.js";
import { ensureAccountProfile, getAccountProfile } from "./lib/payments-api.js";
import "./auth.css";
export default function AuthGate() {
 const [session,setSession]=useState(null),[user,setUser]=useState(null),[profile,setProfile]=useState(null);
 const [demoMode,setDemoMode]=useState(false),[checking,setChecking]=useState(true),[mode,setMode]=useState("signin");
 const [forgotMode,setForgotMode]=useState(false),[recoverySent,setRecoverySent]=useState(false),[recoveryAccessToken,setRecoveryAccessToken]=useState(""),[newPassword,setNewPassword]=useState("");
 const [loginType,setLoginType]=useState("business"),[signupType,setSignupType]=useState("business");
 const [email,setEmail]=useState(""),[password,setPassword]=useState(""),[businessName,setBusinessName]=useState(""),[confirmationCode,setConfirmationCode]=useState(""),[awaitingConfirmation,setAwaitingConfirmation]=useState(false);
 const [loading,setLoading]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState(""),[canResend,setCanResend]=useState(false),[resending,setResending]=useState(false);
 useEffect(()=>{let active=true;const isRecovery=new URLSearchParams(window.location.search).get("reset_password")==="1";getCurrentUser().then(async result=>{if(!active||!result){if(active&&isRecovery){setForgotMode(true);setError("This password reset link is invalid or expired. Request a new one.");}return;}if(isRecovery){setRecoveryAccessToken(result.session.access_token);setForgotMode(true);setRecoverySent(true);return;}const p=await getAccountProfile(result.session.access_token,result.user);const ready=p||await ensureAccountProfile(result.session.access_token,result.user,result.user?.user_metadata?.account_type||"business",result.user?.user_metadata?.business_name);if(active){setSession(result.session);setUser(result.user);setProfile(ready);}}).catch(err=>{if(active){if(isRecovery)setForgotMode(true);setError(err instanceof Error?err.message:"Could not complete email confirmation.");}}).finally(()=>{if(active)setChecking(false);});return()=>{active=false;};},[]);
 async function submit(e){e.preventDefault();if(mode==="signup"&&awaitingConfirmation)return;setError("");setMessage("");if(!email.trim()||!password){setError("Enter your email and password.");return;}if(mode==="signup"&&password.length<8){setError("Use at least 8 characters for your password.");return;}const type=mode==="signup"?signupType:loginType;if(mode==="signup"&&type==="business"&&!businessName.trim()){setError("Enter your business name.");return;}setLoading(true);try{if(mode==="signup"){const r=await signUp(email,password,type,businessName);if(r.session){const p=await ensureAccountProfile(r.session.access_token,r.user,type,businessName);setSession(r.session);setUser(r.user);setProfile(p);}else{setAwaitingConfirmation(true);setCanResend(true);setMessage("We sent a confirmation email. Open it and tap the confirmation link to activate your account.");}}else{const r=await signIn(email,password);const p=await getAccountProfile(r.session.access_token,r.user);const actual=p?.account_type||r.user?.user_metadata?.account_type||"business";if(actual!==type){await signOut();throw new Error("This is a "+actual+" account. Please use the "+(actual==="personal"?"Personal":"Business")+" login.");}const ready=p||await ensureAccountProfile(r.session.access_token,r.user,actual,r.user?.user_metadata?.business_name);setSession(r.session);setUser(r.user);setProfile(ready);}}catch(err){if(mode==="signup")setCanResend(true);setError(err instanceof Error?err.message:"Authentication failed. Please try again.");}finally{setLoading(false);}}
 async function resend(){setError("");setMessage("");setResending(true);try{await resendConfirmation(email);setAwaitingConfirmation(true);setMessage("A fresh confirmation email has been sent. Check your inbox and spam folder.");}catch(e){setError(e.message||"Could not request another confirmation email.");}finally{setResending(false);}}
 async function sendRecovery(){setError("");setMessage("");if(!email.trim()){setError("Enter the email address for your account.");return;}setLoading(true);try{await requestPasswordReset(email);setRecoverySent(true);setMessage("If an account exists for this email, Supabase will send a password reset link. Check your inbox and spam folder.");}catch(e){setError(e.message||"Could not request a password reset link.");}finally{setLoading(false);}}
 async function completeRecovery(){setError("");setMessage("");if(!recoveryAccessToken){setError("Open the password reset link from your email first.");return;}if(newPassword.length<8){setError("Use at least 8 characters for the new password.");return;}setLoading(true);try{await updatePassword(newPassword,recoveryAccessToken);await signOut();setRecoveryAccessToken("");setForgotMode(false);setRecoverySent(false);setNewPassword("");setPassword("");setMessage("Your password has been updated. Sign in with your new password.");}catch(e){setError(e.message||"Password recovery could not be completed.");}finally{setLoading(false);}}
 async function verifyCode(){setError("");setMessage("");setLoading(true);try{const r=await verifySignupOtp(email,confirmationCode);const selectedType=r.user?.user_metadata?.account_type;const accountType=selectedType==="personal"||selectedType==="business"?selectedType:signupType;const p=await ensureAccountProfile(r.session.access_token,r.user,accountType,businessName);setSession(r.session);setUser(r.user);setProfile(p);setAwaitingConfirmation(false);setConfirmationCode("");}catch(e){setError(e instanceof Error?e.message:"Email verification failed. Check the code and try again.");}finally{setLoading(false);}}
 async function logout(){await signOut();setSession(null);setUser(null);setProfile(null);setMode("signin");}
 if(checking)return <div className="auth-loading"><div className="auth-spinner"/>Checking secure workspace…</div>;
 if(session&&user&&profile?.account_type==="personal")return <PersonalHome user={user} profile={profile} accessToken={session.access_token} onSignOut={logout}/>;
 if(session&&user&&profile)return <Shell session={session} user={user} profile={profile} onSignOut={logout}/>;
 const params=new URLSearchParams(window.location.search);if(params.has("reference")||params.has("trxref"))return <main className={"auth-shell auth-"+(mode==="signup"?signupType:loginType)}><section className="auth-panel"><h1>Back from checkout</h1><p className="auth-intro">This page does not confirm payment. The seller checks payment with the provider.</p></section></main>;
 if(demoMode)return <Shell demoMode onExitDemo={()=>setDemoMode(false)}/>;
 if(forgotMode)return <main className="auth-shell auth-business"><section className="auth-panel">
  <div className="auth-brand"><span className="auth-brand-mark">↙</span><span>PAYBRIDGE</span></div>
  <div className="auth-eyebrow">ACCOUNT RECOVERY</div>
  <h1>Reset your password</h1>
  <p className="auth-intro">Request a secure reset link. Open it from your email to choose a new password.</p>
  <form className="auth-form" onSubmit={e=>{e.preventDefault();recoveryAccessToken?completeRecovery():sendRecovery();}}>
   <label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required readOnly={recoverySent}/></label>
   {recoverySent&&!recoveryAccessToken&&<div className="auth-alert auth-message" role="status">If the address matches an account, Supabase will email a reset link. Open it on this device to continue.</div>}
   {recoveryAccessToken&&<label>New password<input type="password" autoComplete="new-password" value={newPassword} onChange={e=>setNewPassword(e.target.value)} placeholder="At least 8 characters" minLength={8} required/></label>}
   {error&&<div className="auth-alert auth-error" role="alert">{error}</div>}{message&&<div className="auth-alert auth-message" role="status">{message}</div>}
   <button className="auth-submit" type="submit" disabled={loading}>{loading?"Please wait…":recoveryAccessToken?"Update password":"Send password reset link"}</button>
  </form>
  <div className="auth-switch"><button type="button" onClick={()=>{setForgotMode(false);setRecoverySent(false);setRecoveryAccessToken("");setNewPassword("");setError("");setMessage("");}}>Back to sign in</button></div>
  <div className="auth-footnote"><span className="auth-live-dot"/>Sandbox environment · No real funds are moved</div>
 </section></main>;
 return <main className={"auth-shell auth-"+(mode==="signup"?signupType:loginType)}><section className="auth-panel">
 <div className="auth-brand"><span className="auth-brand-mark">↙</span><span>paybridge</span></div>
 <div className="auth-eyebrow">{mode==="signup"?"GET STARTED WITH PAYBRIDGE":loginType==="personal"?"YOUR MONEY, YOUR WAY":"POWER YOUR BUSINESS PAYMENTS"}</div>
 <h1>{mode==="signup"?"Create your PAYBRIDGE account":loginType==="personal"?"Welcome back":"Welcome back, business"}</h1>
 <p className="auth-intro">{mode==="signup"?"Choose the experience that fits how you use PAYBRIDGE.":loginType==="personal"?"Sign in to your personal space to view your account and activity.":"Sign in to manage collections, payment requests and business activity."}</p>
 <div className="auth-product-summary"><b>{mode==="signup" ? "One platform, two account experiences." : loginType==="personal" ? "Personal account preview" : "Merchant payment verification and reconciliation"}</b><span>{mode==="signup" ? "Choose Personal for your own account preview or Business to create and verify customer payment links." : loginType==="personal" ? "Explore the personal account interface with clearly labelled sandbox-only payment simulations." : "Create a checkout link, verify Paystack sandbox payments server-side, and review ledger and reconciliation records."}</span><small>SANDBOX PROTOTYPE · NO REAL FUNDS ARE MOVED</small></div>
 {mode==="signin"&&<div className="auth-account-choices" aria-label="Choose account type">
 <button type="button" className={"auth-choice "+(loginType==="personal"?"selected":"")} onClick={()=>{setLoginType("personal");setError("");}}>
 <span className="auth-choice-icon">✦</span><span className="auth-choice-copy"><strong>Personal</strong><small>For everyday payments and your personal account</small></span><span className="auth-choice-arrow">→</span>
 </button>
 <button type="button" className={"auth-choice "+(loginType==="business"?"selected":"")} onClick={()=>{setLoginType("business");setError("");}}>
 <span className="auth-choice-icon">▦</span><span className="auth-choice-copy"><strong>Business</strong><small>For merchants, teams and payment operations</small></span><span className="auth-choice-arrow">→</span>
 </button></div>}
 <form className="auth-form" onSubmit={submit}>
 {mode==="signup"&&awaitingConfirmation?<>
 <label>Email address<input type="email" value={email} readOnly autoComplete="email"/></label>
 <div className="auth-alert auth-message" role="status">We sent a confirmation email to this address. Open it and tap <strong>Confirm email address</strong>. PAYBRIDGE will reopen automatically after Supabase confirms your email. You can also enter the verification code from that email below if the link does not open.</div>
 <label>Confirmation code<input type="text" inputMode="numeric" autoComplete="one-time-code" value={confirmationCode} onChange={e=>setConfirmationCode(e.target.value.replace(/[^0-9]/g,"").slice(0,8))} placeholder="Enter the email code" maxLength={8}/></label>
 <button type="button" className="auth-submit" onClick={verifyCode} disabled={loading||!/^[0-9]{6,8}$/.test(confirmationCode.trim())}>{loading?"Verifying…":"Verify email code"}</button>
 </>:<>
 {mode==="signup"&&<fieldset className="auth-type-field"><legend>Choose your account</legend>
 <label className={signupType==="personal"?"selected":""}><input type="radio" name="accountType" checked={signupType==="personal"} onChange={()=>setSignupType("personal")}/><span className="auth-choice-icon">✦</span><span><strong>Personal</strong><small>For your own payments and account activity</small></span></label>
 <label className={signupType==="business"?"selected":""}><input type="radio" name="accountType" checked={signupType==="business"} onChange={()=>setSignupType("business")}/><span className="auth-choice-icon">▦</span><span><strong>Business</strong><small>For accepting and managing customer payments</small></span></label></fieldset>}
 {mode==="signup"&&signupType==="business"&&<label>Business name<input value={businessName} onChange={e=>setBusinessName(e.target.value)} placeholder="Your business" autoComplete="organization"/></label>}
 <label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" required/></label>
 <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password" autoComplete={mode==="signup"?"new-password":"current-password"} minLength={mode==="signup"?8:undefined} required/></label>
 </>}
 {error&&<div className="auth-alert auth-error" role="alert">{error}</div>}{message&&<div className="auth-alert auth-message" role="status">{message}</div>}
 {canResend&&mode==="signup"&&<button type="button" className="auth-demo-button" onClick={resend} disabled={resending||!email.trim()}>{resending?"Sending email…":"Resend confirmation email"}</button>}
 {mode==="signin"&&<button type="button" className="auth-demo-button" onClick={()=>{setForgotMode(true);setError("");setMessage("");}}>Forgot password?</button>}
 <button className="auth-submit" type="submit" disabled={loading||(mode==="signup"&&awaitingConfirmation)}>{loading?"Please wait…":mode==="signup"&&awaitingConfirmation?"Waiting for confirmation link":mode==="signup"?"Create account":"Sign in"}</button>
 {mode==="signup"&&awaitingConfirmation&&<button type="button" className="auth-demo-button" onClick={()=>{setAwaitingConfirmation(false);setError("");setMessage("");}}>Change email or account details</button>}
 </form>
 <div className="auth-switch">{mode==="signup"?"Already registered?":"New to PAYBRIDGE?"}<button type="button" onClick={()=>{setMode(mode==="signup"?"signin":"signup");setError("");setMessage("");setCanResend(false);setAwaitingConfirmation(false);}}>{mode==="signup"?"Sign in":"Create an account"}</button></div>
 <button type="button" className="auth-demo-button" onClick={()=>setDemoMode(true)}>Back to the demo</button>
 <div className="auth-footnote"><span className="auth-live-dot"/>Sandbox environment · No real funds are moved</div>
 </section></main>;
}