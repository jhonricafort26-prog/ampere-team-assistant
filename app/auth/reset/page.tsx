import { redirect } from "next/navigation";
import { isSupabaseConfigured } from "@/lib/config";
import { ResetPasswordForm } from "./reset-form";

export const dynamic = "force-dynamic";

export default function ResetPasswordPage() {
  if (!isSupabaseConfigured()) redirect("/login");
  return <ResetPasswordForm />;
}
