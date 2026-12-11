import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import fs from "fs";
import path from "path";
import { SESSION_COOKIE } from "./constants";
import type { Role, SessionUser } from "./types";

export { SESSION_COOKIE };

function secret(): string {
  const file = path.join(process.cwd(), ".data", "session-secret");
  try {
    return fs.readFileSync(file, "utf8").trim();
  } catch {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const value = randomBytes(32).toString("hex");
    fs.writeFileSync(file, value, { mode: 0o600 });
    return value;
  }
}

export function signLocalSession(user: SessionUser): string {
  const payload = Buffer.from(
    JSON.stringify({ ...user, exp: Date.now() + 1000 * 60 * 60 * 24 * 14 }),
  ).toString("base64url");
  const sig = createHmac("sha256", secret()).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function readLocalSession(token: string | undefined | null): SessionUser | null {
  if (!token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = createHmac("sha256", secret()).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      id?: string;
      name?: string;
      email?: string;
      role?: Role;
      exp?: number;
    };
    if (!data.exp || data.exp < Date.now()) return null;
    if (!data.id || !data.name) return null;
    if (data.role !== "employee" && data.role !== "manager" && data.role !== "owner") return null;
    return { id: data.id, name: data.name, email: data.email || "", role: data.role };
  } catch {
    return null;
  }
}
