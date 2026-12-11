import { ERRORS } from "@/lib/errors";
import { jsonError } from "@/lib/http";
import { getSession } from "@/lib/session";
import { removeGap } from "@/lib/store";

export const runtime = "nodejs";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getSession();
  if (!user) return Response.json({ code: "session_expired", message: ERRORS.sessionExpired }, { status: 401 });
  const { id } = await context.params;
  try {
    await removeGap(user, id);
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Could not clear that question.");
  }
}
