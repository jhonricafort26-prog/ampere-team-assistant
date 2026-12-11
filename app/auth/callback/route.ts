import { NextResponse } from "next/server";
import { emailAllowed, isSupabaseConfigured } from "@/lib/config";
import { createSupabaseServer } from "@/lib/supabase/server";
import type { EmailOtpType } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const login = new URL("/login", url.origin);
  if (!isSupabaseConfigured()) {
    login.searchParams.set("error", "auth");
    return NextResponse.redirect(login);
  }
  const code = url.searchParams.get("code");
  const tokenHash = url.searchParams.get("token_hash");
  const type = url.searchParams.get("type");
  const supabase = await createSupabaseServer();
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      login.searchParams.set("error", "auth");
      return NextResponse.redirect(login);
    }
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as EmailOtpType });
    if (error) {
      login.searchParams.set("error", "auth");
      return NextResponse.redirect(login);
    }
  } else {
    login.searchParams.set("error", "auth");
    return NextResponse.redirect(login);
  }
  const { data } = await supabase.auth.getUser();
  if (!data.user?.email || !emailAllowed(data.user.email)) {
    await supabase.auth.signOut();
    login.searchParams.set("error", "domain");
    return NextResponse.redirect(login);
  }
  return NextResponse.redirect(new URL("/", url.origin));
}
