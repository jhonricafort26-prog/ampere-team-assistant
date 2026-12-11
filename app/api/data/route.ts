import { getSession } from "@/lib/session";
import { loadArticles, loadGaps, loadPricebook } from "@/lib/store";
import { ERRORS } from "@/lib/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getSession();
  if (!user) return Response.json({ code: "session_expired", message: ERRORS.sessionExpired }, { status: 401 });
  try {
    const [articles, gaps, pricebook] = await Promise.all([loadArticles(), loadGaps(user), loadPricebook()]);
    return Response.json({ user, articles, gaps, pricebook });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not load the knowledge base.";
    return Response.json({ error: message }, { status: 500 });
  }
}
