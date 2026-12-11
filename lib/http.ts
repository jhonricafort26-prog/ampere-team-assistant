export function jsonError(message: string, status?: number): Response {
  const code = status ?? (message.startsWith("Only ") ? 403 : message.includes("no longer") ? 404 : 400);
  return Response.json({ error: message }, { status: code });
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}
