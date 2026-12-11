"use client";

import { useState } from "react";
import { signInDomainError } from "@/lib/config";
import { ERRORS } from "@/lib/errors";
import { createSupabaseBrowser } from "@/lib/supabase/browser";
import type { Role } from "@/lib/types";
import { Bolt } from "@/components/Icons";

export function LoginForm({
  mode,
  error,
  domains = [],
}: {
  mode: "local" | "supabase";
  error?: string;
  domains?: string[];
}) {
  const errorText: Record<string, string> = {
    session: ERRORS.sessionExpired,
    domain: signInDomainError(domains),
    auth: "That sign-in link didn't work. Request a new one.",
  };
  return (
    <div className="login-screen">
      <header className="band">
        <div className="wrap band-top">
          <div className="brand">
            <span className="logo">
              <Bolt />
            </span>
            <span>
              <span className="brand-title">Team Assistant</span>
              <span className="brand-sub">Internal · Company knowledge base</span>
            </span>
          </div>
        </div>
      </header>
      <div className="card login-card">
        <h1>Sign in</h1>
        <p className="muted">Ampere Electric · Las Vegas. This app is for staff only.</p>
        {error && errorText[error] && <p className="form-error">{errorText[error]}</p>}
        {mode === "local" ? <LocalForm /> : <SupabaseForm />}
      </div>
    </div>
  );
}

function LocalForm() {
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("employee");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, role }),
    });
    const data = (await response.json().catch(() => null)) as { error?: string } | null;
    if (!response.ok) {
      setBusy(false);
      setError(data?.error || "Could not sign in.");
      return;
    }
    window.location.href = "/";
  }

  return (
    <form className="stack" onSubmit={submit}>
      <p className="muted">
        Supabase is not configured on this computer, so this sign-in stays on this machine. Everyone who signs in can add
        and edit articles. Pick Manager or Owner only to try those tools.
      </p>
      <div className="field">
        <label htmlFor="local-name">Your name</label>
        <input id="local-name" value={name} required maxLength={80} onChange={(event) => setName(event.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="local-role">Role</label>
        <select id="local-role" value={role} onChange={(event) => setRole(event.target.value as Role)}>
          <option value="employee">Employee</option>
          <option value="manager">Manager</option>
          <option value="owner">Owner</option>
        </select>
      </div>
      {error && <p className="form-error">{error}</p>}
      <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
        Sign in
      </button>
    </form>
  );
}

function SupabaseForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);

  async function sendLink(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const supabase = createSupabaseBrowser();
    const { error: authError } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: { full_name: name.trim() },
      },
    });
    setBusy(false);
    if (authError) {
      setError(authError.message);
      return;
    }
    setSent(true);
  }

  async function google() {
    setError(null);
    const supabase = createSupabaseBrowser();
    const { error: authError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (authError) setError(authError.message);
  }

  if (sent) {
    return (
      <div className="stack">
        <p>Check your email for a sign-in link.</p>
        <button type="button" className="btn btn-secondary" onClick={() => setSent(false)}>
          Use a different email
        </button>
      </div>
    );
  }

  return (
    <form className="stack" onSubmit={sendLink}>
      <div className="field">
        <label htmlFor="staff-name">Your name</label>
        <input
          id="staff-name"
          value={name}
          required
          maxLength={80}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="staff-email">Email</label>
        <input
          id="staff-email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </div>
      {error && <p className="form-error">{error}</p>}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? "Sending…" : "Email me a sign-in link"}
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => void google()}>
        Continue with Google
      </button>
      <p className="muted">With Google, the name on the Google account is saved on articles you add.</p>
    </form>
  );
}
