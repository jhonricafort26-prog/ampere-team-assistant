"use server";

import { AUTH_MESSAGES } from "@/lib/auth-messages";
import { emailAllowed } from "@/lib/config";

export async function emailDomainError(email: string): Promise<string | null> {
  if (emailAllowed(email)) return null;
  return AUTH_MESSAGES.domain;
}
