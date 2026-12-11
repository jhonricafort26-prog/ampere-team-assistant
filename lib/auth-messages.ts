export const MIN_PASSWORD_LENGTH = 8;

export const AUTH_MESSAGES = {
  wrongPassword: "That email or password is wrong.",
  unconfirmed: "Confirm your email first. Check your inbox for the confirmation message.",
  rateLimited: "Too many attempts. Wait a minute and try again.",
  shortPassword: "Use a password of at least 8 characters.",
  domain: "Use your company email address to sign in.",
  alreadyRegistered: "An account with that email already exists. Sign in, or use Forgot password.",
  generic: "That didn't work. Try again.",
  confirmSent: "Check your email to confirm your account. Then sign in with your password.",
  linkSent: "Check your email for a sign-in link.",
  resetSent: "Check your email for a link to set your password.",
  passwordSaved: "Password saved. Next time, sign in with your email and this password.",
} as const;

export function newPasswordError(password: string): string | null {
  if (password.length < MIN_PASSWORD_LENGTH) return AUTH_MESSAGES.shortPassword;
  return null;
}

export function friendlyAuthError(error: { message?: string; status?: number; code?: string } | null | undefined): string {
  const message = (error?.message ?? "").toLowerCase();
  const code = (error?.code ?? "").toLowerCase();
  if (
    code === "invalid_credentials" ||
    message.includes("invalid login credentials") ||
    message.includes("invalid email or password")
  ) {
    return AUTH_MESSAGES.wrongPassword;
  }
  if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
    return AUTH_MESSAGES.unconfirmed;
  }
  if (
    error?.status === 429 ||
    code === "over_request_rate_limit" ||
    code === "over_email_send_rate_limit" ||
    message.includes("rate limit") ||
    message.includes("too many") ||
    message.includes("security purposes")
  ) {
    return AUTH_MESSAGES.rateLimited;
  }
  if (code === "user_already_exists" || message.includes("already registered") || message.includes("already been registered")) {
    return AUTH_MESSAGES.alreadyRegistered;
  }
  if (message.includes("password") && (message.includes("at least") || message.includes("short") || message.includes("weak"))) {
    return AUTH_MESSAGES.shortPassword;
  }
  return AUTH_MESSAGES.generic;
}
