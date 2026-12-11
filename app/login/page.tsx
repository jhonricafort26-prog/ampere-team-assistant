import { redirect } from "next/navigation";
import { allowLocalDemo, allowedEmailDomains, isSupabaseConfigured } from "@/lib/config";
import { getSession } from "@/lib/session";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const params = await searchParams;
  const user = await getSession();
  if (user) redirect("/");
  if (!isSupabaseConfigured() && !allowLocalDemo()) {
    return (
      <div className="login-screen">
        <div className="card login-card">
          <h1>Setup still needed</h1>
          <p>
            This deployment does not have Supabase configured. Add the environment variables from the README, redeploy, and
            the sign-in page will use email and Google.
          </p>
        </div>
      </div>
    );
  }
  return (
    <LoginForm
      mode={isSupabaseConfigured() ? "supabase" : "local"}
      error={params.error}
      domains={allowedEmailDomains()}
    />
  );
}
