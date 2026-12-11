"use client";

import { useState } from "react";
import { AmpereBanner } from "@/components/Brand";
import { AUTH_MESSAGES, friendlyAuthError, newPasswordError } from "@/lib/auth-messages";
import { createSupabaseBrowser } from "@/lib/supabase/browser";

export function SetPasswordForm({ email }: { email: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const tooShort = newPasswordError(password);
    if (tooShort) {
      setError(tooShort);
      setNotice(null);
      return;
    }
    setBusy(true);
    setError(null);
    const supabase = createSupabaseBrowser();
    const { error: updateError } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (updateError) {
      setError(friendlyAuthError(updateError));
      return;
    }
    setPassword("");
    setNotice(AUTH_MESSAGES.passwordSaved);
  }

  return (
    <div className="login-screen">
      <AmpereBanner />
      <div className="card login-card">
        <h1>Set password</h1>
        <p className="muted">
          Signed in as {email}. Use this if you joined with an email link and want to sign in with a password next time.
        </p>
        <form className="stack" onSubmit={save}>
          <div className="field">
            <label htmlFor="account-password">New password</label>
            <input
              id="account-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          <p className="note">At least 8 characters.</p>
          {error && <p className="form-error">{error}</p>}
          {notice && <p>{notice}</p>}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : "Save password"}
          </button>
          <a className="btn btn-secondary" href="/">
            Back to the assistant
          </a>
        </form>
      </div>
    </div>
  );
}
