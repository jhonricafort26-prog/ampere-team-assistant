import { cookies } from "next/headers";
import { allowLocalDemo } from "@/lib/config";
import { SESSION_COOKIE } from "@/lib/constants";
import { readJson } from "@/lib/http";
import { signLocalSession } from "@/lib/local-session";
import type { Role } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!allowLocalDemo()) {
    return Response.json({ error: "Sign in with email or Google." }, { status: 404 });
  }
  const body = (await readJson(request)) as { name?: string; role?: string } | null;
  const name = (body?.name ?? "").trim();
  if (!name || name.length > 80) {
    return Response.json({ error: "Enter your name." }, { status: 400 });
  }
  const role: Role = body?.role === "manager" || body?.role === "owner" ? body.role : "employee";
  const token = signLocalSession({
    id: crypto.randomUUID(),
    name,
    email: "",
    role,
  });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 14,
  });
  return Response.json({ ok: true });
}
