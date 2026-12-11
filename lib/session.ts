import { cookies } from "next/headers";
import { emailAllowed, isSupabaseConfigured } from "./config";
import { readLocalSession, SESSION_COOKIE } from "./local-session";
import { createSupabaseServer } from "./supabase/server";
import type { Role, SessionUser } from "./types";

function nameFromMetadata(meta: Record<string, unknown> | undefined, email: string): string {
  const full = typeof meta?.full_name === "string" ? meta.full_name.trim() : "";
  const name = typeof meta?.name === "string" ? meta.name.trim() : "";
  return full || name || email.split("@")[0] || "Ampere staff";
}

export async function getSession(): Promise<SessionUser | null> {
  if (!isSupabaseConfigured()) {
    const cookieStore = await cookies();
    return readLocalSession(cookieStore.get(SESSION_COOKIE)?.value);
  }
  const supabase = await createSupabaseServer();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user?.email || !emailAllowed(user.email)) return null;
  const { data: profile } = await supabase.from("profiles").select("name, role, email").eq("id", user.id).maybeSingle();
  let name = profile?.name?.trim() || nameFromMetadata(user.user_metadata as Record<string, unknown>, user.email);
  let role = (profile?.role || "employee") as Role;
  if (!profile) {
    name = nameFromMetadata(user.user_metadata as Record<string, unknown>, user.email);
    role = "employee";
    await supabase.from("profiles").insert({ id: user.id, email: user.email, name, role: "employee" });
  }
  if (role !== "manager" && role !== "owner") role = "employee";
  return { id: user.id, email: user.email, name, role };
}
