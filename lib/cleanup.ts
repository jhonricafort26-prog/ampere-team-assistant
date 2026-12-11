import { dateOnlyToIso } from "./format";
import type { SeedArticle } from "./types";

export type RawArticle = {
  title: string;
  category?: string;
  body?: string;
  source?: string;
  addedBy?: string;
  updated?: string;
};

function normTitle(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/**
 * Section 9 cleanup for the exported knowledge base:
 * drop the TEST rain entry, keep the newer mobile-home article,
 * merge Customer Service spellings, and file blank categories
 * with the other customer-service answers (service area, what we do, referrals).
 */
export function cleanSeedArticles(raw: RawArticle[]): SeedArticle[] {
  const kept = new Map<string, SeedArticle & { updatedKey: string }>();
  for (const article of raw) {
    const categoryRaw = (article.category ?? "").trim();
    const title = (article.title ?? "").trim();
    if (!title) continue;
    if (categoryRaw.toLowerCase() === "test") continue;
    if (normTitle(title) === "do we work in the rain") continue;

    let category = categoryRaw;
    if (category.toLowerCase() === "customer service") category = "Customer Service";
    if (!category) category = "Customer Service";

    const next: SeedArticle & { updatedKey: string } = {
      title,
      category,
      body: article.body ?? "",
      source: (article.source ?? "").trim(),
      addedByName: (article.addedBy ?? "").trim(),
      updatedAt: dateOnlyToIso(article.updated),
      updatedKey: article.updated ?? "",
    };
    const key = normTitle(title);
    const prev = kept.get(key);
    if (!prev || next.updatedKey > prev.updatedKey || (next.updatedKey === prev.updatedKey && next.body.length >= prev.body.length)) {
      kept.set(key, next);
    }
  }
  return [...kept.values()].map(({ updatedKey: _updatedKey, ...article }) => article);
}
