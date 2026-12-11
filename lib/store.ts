import { isSupabaseConfigured } from "./config";
import { chunk } from "./chunk";
import {
  deleteArticle,
  deleteGap,
  getDb,
  getPricebook,
  insertArticle,
  insertGap,
  listArticles,
  listGaps,
  replaceDiscounts,
  replaceServices,
  updateArticle,
} from "./local-db";
import { canDeleteArticles, canManageGaps, canUploadPricebook } from "./roles";
import { createSupabaseServer } from "./supabase/server";
import type { Article, ArticleInput, Discount, Gap, PriceItem, Pricebook, PricebookMeta, SessionUser } from "./types";
import { validateArticleInput } from "./validate";

function mapArticle(row: Record<string, unknown>): Article {
  return {
    id: String(row.id),
    title: String(row.title),
    category: String(row.category ?? ""),
    body: String(row.body),
    source: String(row.source ?? ""),
    addedByName: String(row.added_by_name ?? ""),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

function mapItem(row: Record<string, unknown>): PriceItem {
  return {
    code: String(row.code),
    name: String(row.name),
    category: String(row.category),
    price: Number(row.price),
    memberPrice: row.member_price == null ? null : Number(row.member_price),
    description: String(row.description ?? ""),
    warranty: String(row.warranty ?? ""),
    checkMember: Boolean(row.check_member),
    sortKey: Number(row.sort_key ?? 0),
  };
}

function mapDiscount(value: unknown): Discount[] {
  if (!Array.isArray(value)) return [];
  return value as Discount[];
}

function mapMeta(row: Record<string, unknown> | null): PricebookMeta {
  if (!row) return { source: "", exportedAt: null, count: 0, parts: 0, discounts: [], updatedAt: null, updatedBy: "" };
  return {
    source: String(row.source ?? ""),
    exportedAt: row.exported_at ? new Date(String(row.exported_at)).toISOString() : null,
    count: Number(row.count ?? 0),
    parts: Number(row.parts ?? 0),
    discounts: mapDiscount(row.discounts),
    updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : null,
    updatedBy: String(row.updated_by ?? ""),
  };
}

async function sb() {
  return createSupabaseServer();
}

export async function loadArticles(): Promise<Article[]> {
  if (!isSupabaseConfigured()) return listArticles(getDb());
  const supabase = await sb();
  const page: Article[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("kb_articles")
      .select("*")
      .order("category", { ascending: true })
      .order("title", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    page.push(...(data ?? []).map((row) => mapArticle(row as Record<string, unknown>)));
    if (!data || data.length < 1000) break;
  }
  return page;
}

export async function loadGaps(user: SessionUser): Promise<Gap[] | null> {
  if (!canManageGaps(user.role)) return null;
  if (!isSupabaseConfigured()) return listGaps(getDb(), user);
  const supabase = await sb();
  const { data, error } = await supabase.from("gaps").select("*").order("asked_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    id: String(row.id),
    question: String(row.question),
    askedAt: new Date(String(row.asked_at)).toISOString(),
  }));
}

export async function loadPricebook(): Promise<Pricebook> {
  if (!isSupabaseConfigured()) return getPricebook(getDb());
  const supabase = await sb();
  const items: PriceItem[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("pricebook_items")
      .select("*")
      .order("sort_key", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    items.push(...(data ?? []).map((row) => mapItem(row as Record<string, unknown>)));
    if (!data || data.length < 1000) break;
  }
  const { data: meta, error } = await supabase.from("pricebook_meta").select("*").eq("id", 1).maybeSingle();
  if (error) throw new Error(error.message);
  return { meta: mapMeta(meta as Record<string, unknown> | null), items };
}

export async function createArticle(user: SessionUser, input: ArticleInput): Promise<Article> {
  const parsed = validateArticleInput(input);
  if (!parsed.ok) throw new Error(parsed.error);
  if (!isSupabaseConfigured()) return insertArticle(getDb(), user, parsed.value);
  const supabase = await sb();
  const { data, error } = await supabase
    .from("kb_articles")
    .insert({
      title: parsed.value.title,
      category: parsed.value.category,
      body: parsed.value.body,
      source: parsed.value.source,
      added_by_name: user.name,
    })
    .select("*")
    .single();
  if (error) throw new Error(error.message);
  return mapArticle(data as Record<string, unknown>);
}

export async function editArticle(user: SessionUser, id: string, input: ArticleInput): Promise<Article> {
  const parsed = validateArticleInput(input);
  if (!parsed.ok) throw new Error(parsed.error);
  if (!isSupabaseConfigured()) return updateArticle(getDb(), user, id, parsed.value);
  const supabase = await sb();
  const { data, error } = await supabase
    .from("kb_articles")
    .update({
      title: parsed.value.title,
      category: parsed.value.category,
      body: parsed.value.body,
      source: parsed.value.source,
    })
    .eq("id", id)
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("That article is no longer in the knowledge base.");
  return mapArticle(data as Record<string, unknown>);
}

export async function removeArticle(user: SessionUser, id: string): Promise<void> {
  if (!canDeleteArticles(user.role)) throw new Error("Only a manager can delete articles.");
  if (!isSupabaseConfigured()) {
    deleteArticle(getDb(), user, id);
    return;
  }
  const supabase = await sb();
  const { data, error } = await supabase.from("kb_articles").delete().eq("id", id).select("id");
  if (error) throw new Error(error.message);
  if (!data?.length) throw new Error("That article is no longer in the knowledge base.");
}

export async function removeGap(user: SessionUser, id: string): Promise<void> {
  if (!canManageGaps(user.role)) throw new Error("Only a manager can clear unanswered questions.");
  if (!isSupabaseConfigured()) {
    deleteGap(getDb(), user, id);
    return;
  }
  const supabase = await sb();
  const { error } = await supabase.from("gaps").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function recordGap(question: string): Promise<void> {
  const text = question.trim().slice(0, 500);
  if (!text) return;
  if (!isSupabaseConfigured()) {
    insertGap(getDb(), text);
    return;
  }
  const supabase = await sb();
  const { error } = await supabase.from("gaps").insert({ question: text });
  if (error) throw new Error(error.message);
}

export async function saveServices(
  user: SessionUser,
  items: PriceItem[],
  discounts: Discount[],
  source: string,
  exportedAt: string,
  onProgress?: (message: string) => void,
): Promise<void> {
  if (!canUploadPricebook(user.role)) throw new Error("Only an owner can upload a price book.");
  if (!isSupabaseConfigured()) {
    await replaceServices(getDb(), user, items, discounts, source, exportedAt, onProgress);
    return;
  }
  const supabase = await sb();
  const { error: clearError } = await supabase.from("pricebook_staging").delete().gte("sort_key", 0);
  if (clearError) throw new Error(clearError.message);
  const groups = chunk(items, 110);
  const parts = Math.max(1, groups.length);
  if (!groups.length) onProgress?.("Saving part 1 of 1…");
  for (let i = 0; i < groups.length; i++) {
    onProgress?.(`Saving part ${i + 1} of ${parts}…`);
    const rows = groups[i].map((item) => ({
      code: item.code,
      name: item.name,
      category: item.category,
      price: item.price,
      member_price: item.memberPrice,
      description: item.description,
      warranty: item.warranty,
      check_member: item.checkMember,
      sort_key: item.sortKey,
    }));
    const { error } = await supabase.from("pricebook_staging").insert(rows);
    if (error) {
      throw new Error("The upload didn't finish. The current price book was not changed. Try the file again.");
    }
  }
  const { error } = await supabase.rpc("commit_pricebook", {
    meta: {
      source,
      exportedAt,
      count: items.length,
      parts,
      discounts,
      updatedBy: user.name,
    },
  });
  if (error) throw new Error(error.message);
}

export async function saveDiscountList(user: SessionUser, discounts: Discount[], source: string): Promise<void> {
  if (!canUploadPricebook(user.role)) throw new Error("Only an owner can upload a price book.");
  if (!isSupabaseConfigured()) {
    replaceDiscounts(getDb(), user, discounts, source);
    return;
  }
  const current = await loadPricebook();
  const supabase = await sb();
  const { error } = await supabase.from("pricebook_meta").upsert({
    id: 1,
    source: current.meta.source || source,
    exported_at: current.meta.exportedAt,
    count: current.meta.count,
    parts: current.meta.parts,
    discounts,
    updated_at: new Date().toISOString(),
    updated_by: user.name,
  });
  if (error) throw new Error(error.message);
}
