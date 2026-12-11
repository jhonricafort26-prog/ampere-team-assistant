import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/config";
import { getSession } from "@/lib/session";
import { SetPasswordForm } from "./set-password";

export const dynamic = "force-dynamic";

export default async function AccountPage() {
  if (!isSupabaseConfigured()) redirect("/");
  const user = await getSession();
  if (!user) redirect("/login");
  return <SetPasswordForm email={user.email} />;
}
