"use client";
import { useState, type FormEvent } from "react";
import { ShieldCheck, Smartphone, ArrowRight, LockKeyhole, Building2 } from "lucide-react";

export default function LoginScreen() {
  const [employeeId, setEmployeeId] = useState("");
  const [mobile, setMobile] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"details" | "otp">("details");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [devOtp, setDevOtp] = useState("");

  async function requestOtp(event: FormEvent) {
    event.preventDefault(); setError(""); setMessage(""); setBusy(true);
    try {
      const response = await fetch("/api/auth/request-otp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ employeeId, mobile }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "OTP request failed.");
      setStep("otp"); setMessage(data.message || "OTP sent."); setDevOtp(data.developmentOtp || "");
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to request OTP."); }
    finally { setBusy(false); }
  }
  async function verifyOtp(event: FormEvent) {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      const response = await fetch("/api/auth/verify-otp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ employeeId, mobile, otp }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "OTP verification failed.");
      window.location.reload();
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to verify OTP."); }
    finally { setBusy(false); }
  }

  return <main className="login-page">
    <section className="login-visual">
      <div className="brand"><div className="brand-mark"><Building2 size={22} /></div><span>WorkTrack</span></div>
      <div className="visual-copy"><span className="eyebrow">EMPLOYEE EXPERIENCE PLATFORM</span><h1>Workday, made<br /><em>simpler.</em></h1><p>One place for attendance, leave requests and your connection with HR.</p></div>
      <div className="visual-foot"><ShieldCheck size={16} /> Secure employee access</div>
    </section>
    <section className="login-panel"><div className="login-card">
      <div className="mobile-brand"><div className="brand-mark"><Building2 size={20} /></div><strong>WorkTrack</strong></div>
      <span className="eyebrow">WELCOME BACK</span><h2>{step === "details" ? "Sign in to your account" : "Verify your mobile"}</h2>
      <p className="muted">{step === "details" ? "Use the Employee ID and registered mobile number provided by HR." : `Enter the six-digit code sent to ${mobile}.`}</p>
      {step === "details" ? <form onSubmit={requestOtp} className="form-stack">
        <label>Employee ID<input required value={employeeId} onChange={(e) => setEmployeeId(e.target.value.toUpperCase())} placeholder="e.g. EMP001" autoComplete="username" /></label>
        <label>Registered mobile number<div className="input-icon"><Smartphone size={17} /><input required inputMode="tel" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="10-digit mobile number" autoComplete="tel" /></div></label>
        <button className="primary-btn" disabled={busy}>{busy ? "Sending…" : "Continue with OTP"}<ArrowRight size={17} /></button>
      </form> : <form onSubmit={verifyOtp} className="form-stack">
        <label>6-digit OTP<input required maxLength={6} inputMode="numeric" pattern="[0-9]{6}" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="000000" autoComplete="one-time-code" className="otp-input" /></label>
        <button className="primary-btn" disabled={busy || otp.length !== 6}>{busy ? "Verifying…" : "Verify and sign in"}<LockKeyhole size={17} /></button>
        <button type="button" className="text-btn" onClick={() => { setStep("details"); setOtp(""); setMessage(""); setDevOtp(""); }}>Change Employee ID or mobile</button>
      </form>}
      {message && <div className="notice success">{message}{devOtp && <strong className="dev-otp"> Local test OTP: {devOtp}</strong>}</div>}
      {error && <div className="notice error">{error}</div>}
      <div className="login-note"><ShieldCheck size={16} /><span>Your account must be activated by your company Admin/HR.</span></div>
    </div><footer>© {new Date().getFullYear()} WorkTrack HRMS</footer></section>
  </main>;
}
