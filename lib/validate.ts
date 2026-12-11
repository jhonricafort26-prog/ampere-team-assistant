import type { ArticleInput } from "./types";

export function validateArticleInput(
  input: Partial<ArticleInput>,
): { ok: true; value: ArticleInput } | { ok: false; error: string } {
  const title = (input.title ?? "").trim();
  const category = (input.category ?? "").trim();
  const body = (input.body ?? "").trim();
  const source = (input.source ?? "").trim();
  if (!title) return { ok: false, error: "Title is required." };
  if (title.length > 120) return { ok: false, error: "Title must be 120 characters or less." };
  if (category.length > 40) return { ok: false, error: "Category must be 40 characters or less." };
  if (!body) return { ok: false, error: "An answer is required." };
  if (body.length > 20000) return { ok: false, error: "That answer is too long to save." };
  if (source.length > 300) return { ok: false, error: "Source must be 300 characters or less." };
  return { ok: true, value: { title, category, body, source } };
}
