export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function allowLocalDemo(): boolean {
  if (isSupabaseConfigured()) return false;
  if (process.env.VERCEL) return false;
  return true;
}

export function emailAllowed(email: string | null | undefined): boolean {
  const domain = process.env.ALLOWED_EMAIL_DOMAIN?.trim().toLowerCase();
  if (!domain) return true;
  const host = email?.split("@")[1]?.toLowerCase();
  return host === domain;
}

export function xaiModel(): string {
  return process.env.XAI_MODEL?.trim() || "grok-4.7";
}
