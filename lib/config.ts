export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function allowLocalDemo(): boolean {
  if (isSupabaseConfigured()) return false;
  if (process.env.VERCEL) return false;
  return true;
}

export function allowedEmailDomains(): string[] {
  return (process.env.ALLOWED_EMAIL_DOMAIN ?? "")
    .split(",")
    .map((domain) => domain.trim().toLowerCase())
    .filter((domain) => domain.length > 0);
}

export function emailAllowed(email: string | null | undefined): boolean {
  const domains = allowedEmailDomains();
  if (domains.length === 0) return true;
  const host = email?.split("@")[1]?.toLowerCase();
  return Boolean(host && domains.includes(host));
}

export function signInDomainError(domains: string[]): string {
  if (domains.length === 0) return "Use your company email address to sign in.";
  if (domains.length === 1) return `Use an email at ${domains[0]} to sign in.`;
  if (domains.length === 2) return `Use an email at ${domains[0]} or ${domains[1]} to sign in.`;
  const last = domains[domains.length - 1];
  return `Use an email at ${domains.slice(0, -1).join(", ")}, or ${last} to sign in.`;
}

export function xaiModel(): string {
  return process.env.XAI_MODEL?.trim() || "grok-4.7";
}
