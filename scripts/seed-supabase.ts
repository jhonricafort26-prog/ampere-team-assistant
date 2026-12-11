import { articlesFromBots, type BotsFile } from "../lib/bots";
import { loadSeedArticles, loadSeedPricebook } from "../lib/local-db";
import { createSupabaseAdmin } from "../lib/supabase/admin";
import fs from "node:fs";

const force = process.argv.includes("--force");
const botsOnly = process.argv.includes("--bots");
const supabase = createSupabaseAdmin();

async function count(table: string): Promise<number> {
  const { count: n, error } = await supabase.from(table).select("*", { count: "exact", head: true });
  if (error) throw new Error(error.message);
  return n ?? 0;
}

async function seedArticles(articles: ReturnType<typeof loadSeedArticles>) {
  const rows = articles.map((article) => ({
    title: article.title,
    category: article.category,
    body: article.body,
    source: article.source,
    added_by_name: article.addedByName,
    updated_at: article.updatedAt,
  }));
  for (let i = 0; i < rows.length; i += 100) {
    const { error } = await supabase.from("kb_articles").insert(rows.slice(i, i + 100));
    if (error) throw new Error(error.message);
  }
}

async function main() {
  if (botsOnly) {
    const file = JSON.parse(fs.readFileSync("seed/bots.json", "utf8")) as BotsFile;
    const articles = articlesFromBots(file);
    const category = articles[0]?.category || "Bots";
    const { error } = await supabase.from("kb_articles").delete().eq("category", category);
    if (error) throw new Error(error.message);
    await seedArticles(articles);
    console.log(`Replaced ${articles.length} ${category} articles. Other articles were left as they are.`);
    return;
  }

  const articleCount = await count("kb_articles");
  const serviceCount = await count("pricebook_items");
  if ((articleCount > 0 || serviceCount > 0) && !force) {
    console.log(
      `Supabase already has ${articleCount} articles and ${serviceCount} services. Nothing was changed. Run with --force to replace everything, or --bots to refresh only the Bots articles.`,
    );
    return;
  }
  if (force) {
    const deletedArticles = await supabase.from("kb_articles").delete().not("id", "is", null);
    if (deletedArticles.error) throw new Error(deletedArticles.error.message);
    const deletedItems = await supabase.from("pricebook_items").delete().gte("sort_key", 0);
    if (deletedItems.error) throw new Error(deletedItems.error.message);
  }
  const articles = loadSeedArticles();
  await seedArticles(articles);
  const pricebook = loadSeedPricebook();
  for (let i = 0; i < pricebook.items.length; i += 110) {
    const slice = pricebook.items.slice(i, i + 110).map((item) => ({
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
    const { error } = await supabase.from("pricebook_items").insert(slice);
    if (error) throw new Error(error.message);
  }
  const { error } = await supabase.from("pricebook_meta").upsert({
    id: 1,
    source: pricebook.source,
    exported_at: pricebook.exportedAt,
    count: pricebook.items.length,
    parts: Math.max(1, Math.ceil(pricebook.items.length / 110)),
    discounts: pricebook.discounts,
    updated_at: new Date().toISOString(),
    updated_by: "Seed import",
  });
  if (error) throw new Error(error.message);
  console.log(`Seeded ${articles.length} articles and ${pricebook.items.length} services.`);
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
