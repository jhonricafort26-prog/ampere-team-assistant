import fs from "fs";
import path from "path";
import { DatabaseSync } from "node:sqlite";
import { articlesFromBots, type BotsFile } from "./bots";
import { chunk } from "./chunk";
import { cleanSeedArticles, type RawArticle } from "./cleanup";
import { parseCsvText } from "./pricebook";
import { canDeleteArticles, canManageGaps, canUploadPricebook } from "./roles";
import type {
  Article,
  ArticleInput,
  Discount,
  Gap,
  PriceItem,
  Pricebook,
  PricebookMeta,
  SeedArticle,
  SessionUser,
} from "./types";
import { validateArticleInput } from "./validate";

const DATA_PATH = path.join(process.cwd(), ".data", "assistant.db");

let singleton: DatabaseSync | null = null;

export function openDatabase(filename = DATA_PATH): DatabaseSync {
  if (filename !== ":memory:") fs.mkdirSync(path.dirname(filename), { recursive: true });
  const db = new DatabaseSync(filename);
  if (filename !== ":memory:") db.exec("pragma journal_mode = WAL;");
  db.exec("pragma busy_timeout = 5000;");
  migrate(db);
  return db;
}

export function getDb(): DatabaseSync {
  if (!singleton) {
    singleton = openDatabase();
    seedIfEmpty(singleton);
  }
  return singleton;
}

export function migrate(db: DatabaseSync): void {
  db.exec(`
    create table if not exists kb_articles (
      id text primary key,
      title text not null,
      category text not null default '',
      body text not null,
      source text not null default '',
      added_by_name text not null default '',
      added_by text,
      updated_at text not null
    );
    create table if not exists gaps (
      id text primary key,
      question text not null,
      asked_at text not null
    );
    create table if not exists pricebook_meta (
      id integer primary key check (id = 1),
      source text not null default '',
      exported_at text,
      count integer not null default 0,
      parts integer not null default 0,
      discounts text not null default '[]',
      updated_at text,
      updated_by text
    );
    create table if not exists pricebook_items (
      id text primary key,
      code text not null,
      name text not null,
      category text not null,
      price real not null,
      member_price real,
      description text,
      warranty text,
      check_member integer not null default 0,
      sort_key integer not null
    );
    create table if not exists app_meta (
      key text primary key,
      value text not null
    );
    create index if not exists kb_articles_sort on kb_articles (category, title);
    create index if not exists pricebook_items_sort on pricebook_items (sort_key);
  `);
}

function field(row: Record<string, unknown>, key: string): unknown {
  return row[key];
}

function mapArticle(row: Record<string, unknown>): Article {
  return {
    id: String(field(row, "id")),
    title: String(field(row, "title")),
    category: String(field(row, "category") ?? ""),
    body: String(field(row, "body")),
    source: String(field(row, "source") ?? ""),
    addedByName: String(field(row, "added_by_name") ?? ""),
    updatedAt: String(field(row, "updated_at")),
  };
}

function mapItem(row: Record<string, unknown>): PriceItem {
  const member = field(row, "member_price");
  return {
    code: String(field(row, "code")),
    name: String(field(row, "name")),
    category: String(field(row, "category")),
    price: Number(field(row, "price")),
    memberPrice: member == null ? null : Number(member),
    description: String(field(row, "description") ?? ""),
    warranty: String(field(row, "warranty") ?? ""),
    checkMember: Number(field(row, "check_member")) === 1,
    sortKey: Number(field(row, "sort_key") ?? 0),
  };
}

function emptyMeta(): PricebookMeta {
  return { source: "", exportedAt: null, count: 0, parts: 0, discounts: [], updatedAt: null, updatedBy: "" };
}

function readMeta(db: DatabaseSync): PricebookMeta {
  const row = db.prepare("select * from pricebook_meta where id = 1").get() as Record<string, unknown> | undefined;
  if (!row) return emptyMeta();
  let discounts: Discount[] = [];
  try {
    const parsed = JSON.parse(String(field(row, "discounts") || "[]")) as Discount[];
    if (Array.isArray(parsed)) discounts = parsed;
  } catch {
    discounts = [];
  }
  return {
    source: String(field(row, "source") ?? ""),
    exportedAt: field(row, "exported_at") ? String(field(row, "exported_at")) : null,
    count: Number(field(row, "count") ?? 0),
    parts: Number(field(row, "parts") ?? 0),
    discounts,
    updatedAt: field(row, "updated_at") ? String(field(row, "updated_at")) : null,
    updatedBy: String(field(row, "updated_by") ?? ""),
  };
}

export function listArticles(db: DatabaseSync): Article[] {
  const rows = db.prepare("select * from kb_articles order by category, title").all() as Record<string, unknown>[];
  return rows.map(mapArticle);
}

export function listGaps(db: DatabaseSync, user: SessionUser): Gap[] | null {
  if (!canManageGaps(user.role)) return null;
  const rows = db.prepare("select * from gaps order by asked_at desc").all() as Record<string, unknown>[];
  return rows.map((row) => ({
    id: String(field(row, "id")),
    question: String(field(row, "question")),
    askedAt: String(field(row, "asked_at")),
  }));
}

export function getPricebook(db: DatabaseSync): Pricebook {
  const items = (db.prepare("select * from pricebook_items order by sort_key").all() as Record<string, unknown>[]).map(
    mapItem,
  );
  return { meta: readMeta(db), items };
}

export function insertArticle(db: DatabaseSync, user: SessionUser, input: ArticleInput): Article {
  const parsed = validateArticleInput(input);
  if (!parsed.ok) throw new Error(parsed.error);
  const id = crypto.randomUUID();
  const updatedAt = new Date().toISOString();
  db.prepare(
    `insert into kb_articles (id, title, category, body, source, added_by_name, added_by, updated_at)
     values (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, parsed.value.title, parsed.value.category, parsed.value.body, parsed.value.source, user.name, user.id, updatedAt);
  return {
    id,
    ...parsed.value,
    addedByName: user.name,
    updatedAt,
  };
}

export function updateArticle(db: DatabaseSync, user: SessionUser, id: string, input: ArticleInput): Article {
  const parsed = validateArticleInput(input);
  if (!parsed.ok) throw new Error(parsed.error);
  const existing = db.prepare("select * from kb_articles where id = ?").get(id) as Record<string, unknown> | undefined;
  if (!existing) throw new Error("That article is no longer in the knowledge base.");
  const updatedAt = new Date().toISOString();
  db.prepare(
    `update kb_articles set title = ?, category = ?, body = ?, source = ?, updated_at = ? where id = ?`,
  ).run(parsed.value.title, parsed.value.category, parsed.value.body, parsed.value.source, updatedAt, id);
  return {
    id,
    ...parsed.value,
    addedByName: String(field(existing, "added_by_name") ?? ""),
    updatedAt,
  };
}

export function deleteArticle(db: DatabaseSync, user: SessionUser, id: string): void {
  if (!canDeleteArticles(user.role)) throw new Error("Only a manager can delete articles.");
  const result = db.prepare("delete from kb_articles where id = ?").run(id);
  if (Number(result.changes) === 0) throw new Error("That article is no longer in the knowledge base.");
}

export function insertGap(db: DatabaseSync, question: string): void {
  const text = question.trim().slice(0, 500);
  if (!text) return;
  db.prepare("insert into gaps (id, question, asked_at) values (?, ?, ?)").run(
    crypto.randomUUID(),
    text,
    new Date().toISOString(),
  );
}

export function deleteGap(db: DatabaseSync, user: SessionUser, id: string): void {
  if (!canManageGaps(user.role)) throw new Error("Only a manager can clear unanswered questions.");
  db.prepare("delete from gaps where id = ?").run(id);
}

function writeItems(db: DatabaseSync, items: PriceItem[]): void {
  const insert = db.prepare(
    `insert into pricebook_items
      (id, code, name, category, price, member_price, description, warranty, check_member, sort_key)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const item of items) {
    insert.run(
      crypto.randomUUID(),
      item.code,
      item.name,
      item.category,
      item.price,
      item.memberPrice,
      item.description,
      item.warranty,
      item.checkMember ? 1 : 0,
      item.sortKey,
    );
  }
}

function writeMeta(
  db: DatabaseSync,
  meta: { source: string; exportedAt: string | null; count: number; parts: number; discounts: Discount[]; updatedBy: string },
): void {
  const updatedAt = new Date().toISOString();
  db.prepare(
    `insert into pricebook_meta (id, source, exported_at, count, parts, discounts, updated_at, updated_by)
     values (1, ?, ?, ?, ?, ?, ?, ?)
     on conflict(id) do update set
       source = excluded.source,
       exported_at = excluded.exported_at,
       count = excluded.count,
       parts = excluded.parts,
       discounts = excluded.discounts,
       updated_at = excluded.updated_at,
       updated_by = excluded.updated_by`,
  ).run(meta.source, meta.exportedAt, meta.count, meta.parts, JSON.stringify(meta.discounts), updatedAt, meta.updatedBy);
}

export async function replaceServices(
  db: DatabaseSync,
  user: SessionUser,
  items: PriceItem[],
  discounts: Discount[],
  source: string,
  exportedAt: string,
  onProgress?: (message: string) => void,
): Promise<void> {
  if (!canUploadPricebook(user.role)) throw new Error("Only an owner can upload a price book.");
  const parts = Math.max(1, Math.ceil(items.length / 110));
  const groups = chunk(items, 110);
  db.exec("begin");
  try {
    db.exec("delete from pricebook_items");
    if (!groups.length) onProgress?.("Saving part 1 of 1…");
    for (let i = 0; i < groups.length; i++) {
      onProgress?.(`Saving part ${i + 1} of ${groups.length}…`);
      if (onProgress) await new Promise((resolve) => setTimeout(resolve, 0));
      writeItems(db, groups[i]);
    }
    writeMeta(db, { source, exportedAt, count: items.length, parts, discounts, updatedBy: user.name });
    db.exec("commit");
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}

export function replaceDiscounts(db: DatabaseSync, user: SessionUser, discounts: Discount[], source: string): void {
  if (!canUploadPricebook(user.role)) throw new Error("Only an owner can upload a price book.");
  const current = readMeta(db);
  writeMeta(db, {
    source: current.source || source,
    exportedAt: current.exportedAt,
    count: current.count,
    parts: current.parts,
    discounts,
    updatedBy: user.name,
  });
}

export function loadSeedArticles(): SeedArticle[] {
  const raw = JSON.parse(fs.readFileSync(path.join(process.cwd(), "seed/knowledge-base.json"), "utf8")) as RawArticle[];
  const bots = JSON.parse(fs.readFileSync(path.join(process.cwd(), "seed/bots.json"), "utf8")) as BotsFile;
  return [...cleanSeedArticles(raw), ...articlesFromBots(bots)];
}

export function loadSeedPricebook(): { items: PriceItem[]; discounts: Discount[]; exportedAt: string; source: string } {
  const servicesName = "Ampere_Pricebook_services_2026-12-11.csv";
  const discountsName = "Ampere_Pricebook_discounts-and-fees_2026-12-11.csv";
  const services = parseCsvText(
    servicesName,
    fs.readFileSync(path.join(process.cwd(), "seed/pricebook", servicesName), "utf8"),
  );
  const discounts = parseCsvText(
    discountsName,
    fs.readFileSync(path.join(process.cwd(), "seed/pricebook", discountsName), "utf8"),
  );
  if (services.kind !== "services" || discounts.kind !== "discounts") {
    throw new Error("Seed price book files are not in the expected format.");
  }
  return { items: services.items, discounts: discounts.discounts, exportedAt: services.exportedAt, source: services.source };
}

function insertSeedArticles(db: DatabaseSync, articles: SeedArticle[]): void {
  const insert = db.prepare(
    `insert into kb_articles (id, title, category, body, source, added_by_name, added_by, updated_at)
     values (?, ?, ?, ?, ?, ?, null, ?)`,
  );
  for (const article of articles) {
    insert.run(
      crypto.randomUUID(),
      article.title,
      article.category,
      article.body,
      article.source,
      article.addedByName,
      article.updatedAt,
    );
  }
}

export function seedIfEmpty(db: DatabaseSync): void {
  const marked = db.prepare("select value from app_meta where key = 'seeded'").get() as { value?: string } | undefined;
  if (marked?.value === "1") return;
  const count = db.prepare("select count(*) as n from kb_articles").get() as { n: number };
  if (Number(count.n) > 0) {
    db.prepare("insert into app_meta (key, value) values ('seeded', '1') on conflict(key) do update set value = '1'").run();
    return;
  }
  seedAll(db);
}

export function seedAll(db: DatabaseSync): void {
  const articles = loadSeedArticles();
  const pricebook = loadSeedPricebook();
  db.exec("begin");
  try {
    db.exec("delete from kb_articles");
    db.exec("delete from pricebook_items");
    insertSeedArticles(db, articles);
    writeItems(db, pricebook.items);
    writeMeta(db, {
      source: pricebook.source,
      exportedAt: pricebook.exportedAt,
      count: pricebook.items.length,
      parts: Math.max(1, Math.ceil(pricebook.items.length / 110)),
      discounts: pricebook.discounts,
      updatedBy: "Seed import",
    });
    db.prepare("insert into app_meta (key, value) values ('seeded', '1') on conflict(key) do update set value = '1'").run();
    db.exec("commit");
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
}

export function replaceBotArticles(db: DatabaseSync): number {
  const bots = JSON.parse(fs.readFileSync(path.join(process.cwd(), "seed/bots.json"), "utf8")) as BotsFile;
  const articles = articlesFromBots(bots);
  const category = articles[0]?.category || "Bots";
  db.exec("begin");
  try {
    db.prepare("delete from kb_articles where category = ?").run(category);
    insertSeedArticles(db, articles);
    db.exec("commit");
  } catch (error) {
    db.exec("rollback");
    throw error;
  }
  return articles.length;
}
