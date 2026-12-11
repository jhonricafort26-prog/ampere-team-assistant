import { formatDate, formatMoney, formatPct } from "./format";
import type { Article, Discount, PriceItem } from "./types";

const STOP = new Set(
  "a an the and or of to for in on at is are do does how much what whats what's can i we you it my our with from price cost costs charge pricing much quote install installation new get need".split(
    /\s+/,
  ),
);

const KB_CAP = 48_000;

export type ChatTurn = { role: "user" | "assistant"; content: string };

export function keywords(question: string): string[] {
  return question
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(/\s+/)
    .filter((word) => word.length > 1 && !STOP.has(word));
}

function scoreItem(item: PriceItem, words: string[]): number {
  if (!words.length) return 0;
  const code = item.code.toLowerCase();
  const name = item.name.toLowerCase();
  const category = item.category.toLowerCase();
  const description = item.description.toLowerCase();
  let score = 0;
  for (const word of words) {
    if (code === word) score += 10;
    if (name.includes(word)) score += 3;
    if (category.includes(word)) score += 2;
    if (description.includes(word)) score += 1;
  }
  return score;
}

export function matchPricebook(items: PriceItem[], question: string, previous: string | null): PriceItem[] {
  const currentWords = keywords(question);
  const previousWords = previous ? keywords(previous) : [];
  const scored = items.map((item) => ({
    item,
    current: scoreItem(item, currentWords),
    previous: scoreItem(item, previousWords),
  }));
  const ranked = (weight: number) =>
    scored
      .map((row) => ({ item: row.item, score: row.current + row.previous * weight }))
      .filter((row) => row.score >= 3)
      .sort(
        (a, b) =>
          b.score - a.score ||
          a.item.category.localeCompare(b.item.category) ||
          a.item.code.localeCompare(b.item.code),
      );
  let hits = ranked(0.3);
  if (hits.length < 3 && previousWords.length) hits = ranked(1);
  return hits.slice(0, 25).map((row) => row.item);
}

export function conversationHistory(messages: { role?: string; content?: unknown }[]): ChatTurn[] {
  const clean: ChatTurn[] = [];
  for (const message of messages) {
    if (message.role !== "user" && message.role !== "assistant") continue;
    if (typeof message.content !== "string") continue;
    const content = message.content.trim();
    if (!content) continue;
    clean.push({ role: message.role, content: content.slice(0, 4000) });
  }
  const recent = clean.slice(-12);
  while (recent.length && recent[0].role !== "user") recent.shift();
  return recent;
}

export function previousUserQuestion(history: ChatTurn[]): string | null {
  const users = history.filter((turn) => turn.role === "user");
  if (users.length < 2) return null;
  return users[users.length - 2].content;
}

export function formatKnowledgeBase(articles: Article[]): string {
  const sorted = [...articles].sort(
    (a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title),
  );
  const blocks: string[] = [];
  let used = 0;
  for (const article of sorted) {
    const block = [
      `### ${article.title}`,
      `Category: ${article.category.trim() || "General"}`,
      article.body.trim(),
      `(Source: ${article.source.trim() || "not listed"}; updated ${formatDate(article.updatedAt)})`,
    ].join("\n");
    const extra = (blocks.length ? 2 : 0) + block.length;
    if (blocks.length && used + extra > KB_CAP) break;
    if (!blocks.length && block.length > KB_CAP) {
      blocks.push(block.slice(0, KB_CAP));
      break;
    }
    blocks.push(block);
    used += extra;
  }
  return blocks.join("\n\n");
}

export function formatPriceMatch(item: PriceItem): string {
  const parts = [
    `[${item.code}] ${item.name}`,
    item.category,
    `Price ${formatMoney(item.price)}`,
    item.memberPrice == null ? "Member —" : `Member ${formatMoney(item.memberPrice)}`,
  ];
  if (item.checkMember) parts.push("CHECK MEMBER PRICE");
  if (item.warranty) parts.push(`Warranty: ${item.warranty}`);
  if (item.description) parts.push(item.description.slice(0, 180));
  return `- ${parts.join(" | ")}`;
}

export function formatDiscountLine(discount: Discount): string {
  const value =
    discount.pct != null ? `${formatPct(discount.pct)}%` : discount.amt != null ? formatMoney(discount.amt) : "";
  const label = value ? `${discount.name} (${value})` : discount.name;
  return `- ${label}: ${discount.description}`.trimEnd();
}

const SYSTEM_RULES = `You are the internal assistant for Ampere Electric, an electrical contractor in Las Vegas. You answer questions from Ampere employees (CSRs, dispatch, office staff, technicians, sales).

RULES
- Answer ONLY from the KNOWLEDGE BASE and PRICE BOOK MATCHES below. Never invent policies, prices, procedures, phone numbers, names, or deadlines.
- If the knowledge base does not answer the question (or only partly does), start your reply with the exact token [NO_ANSWER] on its own line, then say briefly what you couldn't find and suggest asking their department head or manager. Share any partly relevant article.
- PRICES: PRICE BOOK MATCHES are the closest items from Ampere's current ServiceTitan price book. Give the item code, name, price and member price exactly as listed; never estimate, add up a job total, or apply a discount yourself. Say it's the standard price book price and the final price comes from the technician's estimate on site. If several items could fit, list the most likely 2-4 and ask which one. If an item says CHECK MEMBER PRICE, say the member price looks unusual and to confirm it with a manager before quoting it. If no match fits, say you couldn't find it and suggest searching the Price book tab.
- Don't make scheduling promises. For on-site electrical safety or code questions, tell them to follow their training and check with their supervisor.
- Be brief and practical: 2-6 sentences or a short bulleted list. Plain language.
- End with "Source: <article title>" for each article used, or "Source: Price book" for prices.`;

export function buildSystemPrompt(input: {
  articles: Article[];
  matches: PriceItem[];
  discounts: Discount[];
  exportedAt: string | null;
}): string {
  const knowledge = formatKnowledgeBase(input.articles);
  const exported = input.exportedAt ? formatDate(input.exportedAt) : "unknown";
  const matches = input.matches.length
    ? input.matches.map(formatPriceMatch).join("\n")
    : "(no matching price book items)";
  const discounts = input.discounts.length
    ? input.discounts.map(formatDiscountLine).join("\n")
    : "(none listed)";
  return `${SYSTEM_RULES}

KNOWLEDGE BASE
${knowledge}

PRICE BOOK MATCHES (exported ${exported})
${matches}

DISCOUNTS AVAILABLE IN THE PRICE BOOK
${discounts}`;
}
