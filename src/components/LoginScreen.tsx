"use client";
import { useState, type FormEvent } from "react";
import { ShieldCheck, ArrowRight, LockKeyhole, Building2 } from "lucide-react";

export default function LoginScreen() {
  const [employeeId, setEmployeeId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ employeeId: employeeId.trim().toUpperCase(), password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to sign in.");
      window.location.reload();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Unable to sign in.");
    } finally {
      setBusy(false);
    }
  }

  return <main className="login-page">
    <section className="login-visual">
      <div className="brand"><div className="brand-mark"><Building2 size={22} /></div><span>WorkTrack</span></div>
      <div className="visual-copy"><span className="eyebrow">EMPLOYEE EXPERIENCE PLATFORM</span><h1>Workday, made<br /><em>simpler.</em></h1><p>One place for attendance, leave requests and your connection with HR.</p></div>
      <div className="visual-foot"><ShieldCheck size={16} /> Secure employee access</div>
    </section>
    <section className="login-panel"><div className="login-card">
      <div className="mobile-brand"><div className="brand-mark"><Building2 size={20} /></div><strong>WorkTrack</strong></div>
      <span className="eyebrow">WELCOME BACK</span>
      <h2>Sign in to your account</h2>
      <p className="muted">Use the Employee ID and password provided by your company Admin/HR.</p>
      <form onSubmit={signIn} className="form-stack">
        <label>Employee ID<input required value={employeeId} onChange={(e) => setEmployeeId(e.target.value.toUpperCase())} placeholder="e.g. EMP001" autoComplete="username" /></label>
        <label>Password<input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Enter your password" autoComplete="current-password" /></label>
        <button className="primary-btn" disabled={busy || !employeeId.trim() || !password}>{busy ? "Signing inâ€¦" : "Sign in"}<ArrowRight size={17} /></button>
      </form>
      {error && <div className="notice error">{error}</div>}
      <div className="login-note"><LockKeyhole size={16} /><span>Forgot your password? Contact HR/Admin to reset it.</span></div>
    </div><footer>Â© {new Date().getFullYear()} WorkTrack HRMS</footer></section>
  </main>;
}