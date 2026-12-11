"use client";

import { useState } from "react";
import { signInDomainError } from "@/lib/config";
import { ERRORS } from "@/lib/errors";
import { createSupabaseBrowser } from "@/lib/supabase/browser";
import type { Role } from "@/lib/types";
import { AmpereBanner } from "@/components/Brand";
import { AUTH_MESSAGES, friendlyAuthError, newPasswordError } from "@/lib/auth-messages";
import { emailDomainError } from "./actions";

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
      <AmpereBanner />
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

type View = "password" | "link" | "signup" | "forgot";

function SupabaseForm() {
  const [view, setView] = useState<View>("password");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function switchView(next: View) {
    setView(next);
    setError(null);
    setNotice(null);
    setPassword("");
    setBusy(false);
  }

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const domain = await emailDomainError(email.trim());
    if (domain) {
      setBusy(false);
      setError(domain);
      return;
    }
    const supabase = createSupabaseBrowser();
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (authError) {
      setBusy(false);
      setError(friendlyAuthError(authError));
      return;
    }
    window.location.href = "/";
  }

  async function sendLink(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const domain = await emailDomainError(email.trim());
    if (domain) {
      setBusy(false);
      setError(domain);
      return;
    }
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
      setError(friendlyAuthError(authError));
      return;
    }
    setNotice(AUTH_MESSAGES.linkSent);
  }

  async function createAccount(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const tooShort = newPasswordError(password);
    if (tooShort) {
      setBusy(false);
      setError(tooShort);
      return;
    }
    const domain = await emailDomainError(email.trim());
    if (domain) {
      setBusy(false);
      setError(domain);
      return;
    }
    const supabase = createSupabaseBrowser();
    const { data, error: authError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: { full_name: name.trim() },
      },
    });
    if (authError) {
      setBusy(false);
      setError(friendlyAuthError(authError));
      return;
    }
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      setBusy(false);
      setError(AUTH_MESSAGES.alreadyRegistered);
      return;
    }
    if (!data.session) {
      setBusy(false);
      setNotice(AUTH_MESSAGES.confirmSent);
      return;
    }
    window.location.href = "/";
  }

  async function forgot(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const domain = await emailDomainError(email.trim());
    if (domain) {
      setBusy(false);
      setError(domain);
      return;
    }
    const supabase = createSupabaseBrowser();
    const { error: authError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/reset`,
    });
    setBusy(false);
    if (authError) {
      setError(friendlyAuthError(authError));
      return;
    }
    setNotice(AUTH_MESSAGES.resetSent);
  }

  async function google() {
    setError(null);
    const supabase = createSupabaseBrowser();
    const { error: authError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (authError) setError(friendlyAuthError(authError));
  }

  if (notice) {
    return (
      <div className="stack">
        <p>{notice}</p>
        <button type="button" className="btn btn-secondary" onClick={() => switchView("password")}>
          Back to sign in
        </button>
      </div>
    );
  }

  if (view === "link") {
    return (
      <form className="stack" onSubmit={sendLink}>
        <p className="muted">We will email you a one-time sign-in link.</p>
        <div className="field">
          <label htmlFor="link-name">Your name</label>
          <input id="link-name" value={name} required maxLength={80} autoComplete="name" onChange={(event) => setName(event.target.value)} />
        </div>
        <EmailField id="link-email" email={email} onChange={setEmail} />
        {error && <p className="form-error">{error}</p>}
        <button type="submit" className="btn btn-secondary" disabled={busy}>
          {busy ? "Sending…" : "Email me a sign-in link"}
        </button>
        <button type="button" className="linkish" onClick={() => switchView("password")}>
          Back to password sign-in
        </button>
      </form>
    );
  }

  if (view === "signup") {
    return (
      <form className="stack" onSubmit={createAccount}>
        <p className="muted">Create an account with your work email. New accounts start as employees.</p>
        <div className="field">
          <label htmlFor="signup-name">Your name</label>
          <input id="signup-name" value={name} required maxLength={80} autoComplete="name" onChange={(event) => setName(event.target.value)} />
        </div>
        <EmailField id="signup-email" email={email} onChange={setEmail} />
        <PasswordField id="signup-password" password={password} onChange={setPassword} autoComplete="new-password" minLength={8} />
        <p className="note">At least 8 characters.</p>
        {error && <p className="form-error">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Creating…" : "Create account"}
        </button>
        <button type="button" className="linkish" onClick={() => switchView("password")}>
          Back to sign in
        </button>
      </form>
    );
  }

  if (view === "forgot") {
    return (
      <form className="stack" onSubmit={forgot}>
        <p className="muted">We will email you a link to set a new password.</p>
        <EmailField id="forgot-email" email={email} onChange={setEmail} />
        {error && <p className="form-error">{error}</p>}
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Sending…" : "Email me a reset link"}
        </button>
        <button type="button" className="linkish" onClick={() => switchView("password")}>
          Back to sign in
        </button>
      </form>
    );
  }

  return (
    <form className="stack" onSubmit={signIn}>
      <EmailField id="staff-email" email={email} onChange={setEmail} />
      <PasswordField id="staff-password" password={password} onChange={setPassword} autoComplete="current-password" />
      {error && <p className="form-error">{error}</p>}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
      <button type="button" className="linkish" onClick={() => switchView("forgot")}>
        Forgot password?
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => switchView("link")}>
        Email me a sign-in link
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => switchView("signup")}>
        Create account
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => void google()}>
        Continue with Google
      </button>
      <p className="muted">With Google, the name on the Google account is saved on articles you add.</p>
    </form>
  );
}

function EmailField({ id, email, onChange }: { id: string; email: string; onChange: (value: string) => void }) {
  return (
    <div className="field">
      <label htmlFor={id}>Email</label>
      <input
        id={id}
        type="email"
        autoComplete="email"
        autoCapitalize="none"
        required
        value={email}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

function PasswordField({
  id,
  password,
  onChange,
  autoComplete,
  minLength,
}: {
  id: string;
  password: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  minLength?: number;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>Password</label>
      <input
        id={id}
        type="password"
        autoComplete={autoComplete}
        required
        minLength={minLength}
        value={password}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}
