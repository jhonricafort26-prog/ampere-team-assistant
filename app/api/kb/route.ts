import { ERRORS } from "@/lib/errors";
import { jsonError, readJson } from "@/lib/http";
import { getSession } from "@/lib/session";
import { createArticle } from "@/lib/store";
import type { ArticleInput } from "@/lib/types";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return Response.json({ code: "session_expired", message: ERRORS.sessionExpired }, { status: 401 });
  const body = (await readJson(request)) as Partial<ArticleInput> | null;
  try {
    const article = await createArticle(user, {
      title: body?.title ?? "",
      category: body?.category ?? "",
      body: body?.body ?? "",
      source: body?.source ?? "",
    });
    return Response.json({ article });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not save the article.");
  }
}
