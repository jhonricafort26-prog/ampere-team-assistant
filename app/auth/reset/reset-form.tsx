"use client";

import { useEffect, useState } from "react";
import type { EmailOtpType } from "@supabase/supabase-js";
import { AmpereBanner } from "@/components/Brand";
import { AUTH_MESSAGES, friendlyAuthError, newPasswordError } from "@/lib/auth-messages";
import { createSupabaseBrowser } from "@/lib/supabase/browser";
import { emailDomainError } from "@/app/login/actions";

const RECOVERY_FLAG = "ampere-password-recovery";

type Phase = "checking" | "ready" | "invalid" | "saved";

const recoveryAttempts = new Map<string, Promise<{ phase: "ready" | "invalid"; error: string | null }>>();

function establishRecovery(): Promise<{ phase: "ready" | "invalid"; error: string | null }> {
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  const tokenHash = params.get("token_hash");
  const type = params.get("type");
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const hashRecovery = hash.get("type") === "recovery" && Boolean(hash.get("access_token"));
  const remembered = sessionStorage.getItem(RECOVERY_FLAG) === "1";
  const key = code || tokenHash || (hashRecovery ? "hash" : remembered ? "remembered" : "none");
  const existing = recoveryAttempts.get(key);
  if (existing) return existing;

  const attempt = (async () => {
    if (key === "none") return { phase: "invalid" as const, error: null };
    const supabase = createSupabaseBrowser();
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        const { data } = await supabase.auth.getUser();
        if (!data.user) return { phase: "invalid" as const, error: null };
      }
    } else if (tokenHash && type) {
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as EmailOtpType });
      if (error) return { phase: "invalid" as const, error: null };
    } else if (hashRecovery) {
      const { data } = await supabase.auth.getSession();
      if (!data.session) return { phase: "invalid" as const, error: null };
    }

    const { data } = await supabase.auth.getUser();
    const email = data.user?.email;
    if (!email) return { phase: "invalid" as const, error: null };
    const domain = await emailDomainError(email);
    if (domain) {
      await supabase.auth.signOut();
      sessionStorage.removeItem(RECOVERY_FLAG);
      return { phase: "invalid" as const, error: domain };
    }
    sessionStorage.setItem(RECOVERY_FLAG, "1");
    if (window.location.pathname === "/auth/reset" && (window.location.search || window.location.hash)) {
      window.history.replaceState(null, "", "/auth/reset");
    }
    return { phase: "ready" as const, error: null };
  })();

  recoveryAttempts.set(key, attempt);
  return attempt;
}

export function ResetPasswordForm() {
  const [phase, setPhase] = useState<Phase>("checking");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancel = false;
    void establishRecovery().then((result) => {
      if (cancel) return;
      setError(result.error);
      setPhase(result.phase);
    });
    return () => {
      cancel = true;
    };
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const tooShort = newPasswordError(password);
    if (tooShort) {
      setError(tooShort);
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
    sessionStorage.removeItem(RECOVERY_FLAG);
    setPhase("saved");
    window.location.href = "/";
  }

  return (
    <div className="login-screen">
      <AmpereBanner />
      <div className="card login-card">
        <h1>Set a new password</h1>
        {phase === "checking" && <p className="muted">Checking your reset link…</p>}
        {phase === "invalid" && (
          <div className="stack">
            <p>{error || "This reset link is invalid or expired. Request a new one from the sign-in page."}</p>
            <a className="btn btn-secondary" href="/login">
              Back to sign in
            </a>
          </div>
        )}
        {phase === "ready" && (
          <form className="stack" onSubmit={save}>
            <p className="muted">Choose a password of at least 8 characters.</p>
            <div className="field">
              <label htmlFor="reset-password">New password</label>
              <input
                id="reset-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            {error && <p className="form-error">{error}</p>}
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Saving…" : "Save password"}
            </button>
          </form>
        )}
        {phase === "saved" && <p>{AUTH_MESSAGES.passwordSaved}</p>}
      </div>
    </div>
  );
}
