import { ERRORS } from "@/lib/errors";
import { jsonError, readJson } from "@/lib/http";
import { getSession } from "@/lib/session";
import { editArticle, removeArticle } from "@/lib/store";
import type { ArticleInput } from "@/lib/types";

export const runtime = "nodejs";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const user = await getSession();
  if (!user) return Response.json({ code: "session_expired", message: ERRORS.sessionExpired }, { status: 401 });
  const { id } = await context.params;
  const body = (await readJson(request)) as Partial<ArticleInput> | null;
  try {
    const article = await editArticle(user, id, {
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

export async function DELETE(_request: Request, context: Context) {
  const user = await getSession();
  if (!user) return Response.json({ code: "session_expired", message: ERRORS.sessionExpired }, { status: 401 });
  const { id } = await context.params;
  try {
    await removeArticle(user, id);
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not delete the article.");
  }
}
