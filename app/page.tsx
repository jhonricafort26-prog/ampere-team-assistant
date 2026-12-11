import { redirect } from "next/navigation";
import { App } from "@/components/App";
import { isSupabaseConfigured } from "@/lib/config";
import { getSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const user = await getSession();
  if (!user) redirect("/login");
  return <App user={user} canSetPassword={isSupabaseConfigured()} />;
}
