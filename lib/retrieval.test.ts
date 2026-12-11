import assert from "node:assert/strict";
import test from "node:test";
import { AnswerGate } from "./answer-gate";
import { articlesFromBots, type BotsFile } from "./bots";
import { cleanSeedArticles, type RawArticle } from "./cleanup";
import fs from "node:fs";
import { buildSystemPrompt, conversationHistory, formatKnowledgeBase, formatPriceMatch, keywords, matchPricebook } from "./retrieval";
import { loadSeedPricebook } from "./local-db";
import type { Article, PriceItem } from "./types";

function item(partial: Partial<PriceItem> & Pick<PriceItem, "code" | "name">): PriceItem {
  return {
    category: "Electrical",
    price: 100,
    memberPrice: 80,
    description: "",
    warranty: "",
    checkMember: false,
    sortKey: 0,
    ...partial,
  };
}

test("price search drops stop words and ranks code, name, and category", () => {
  assert.deepEqual(keywords("What's the price for a 200 amp panel?"), ["200", "amp", "panel"]);
  const items = [
    item({ code: "E1123", name: "Generator maintenance", category: "Generators", price: 0, memberPrice: null }),
    item({ code: "P200", name: "200 amp panel change", category: "Panels", price: 4200, memberPrice: 3900, description: "Main panel" }),
    item({ code: "X1", name: "Outlet", description: "panel note only once" }),
  ];
  const hits = matchPricebook(items, "What's the price for a 200 amp panel?", null);
  assert.equal(hits[0]?.code, "P200");
  assert.ok(hits.length <= 25);
  const odd = item({ code: "ODD", name: "Odd member", price: 200, memberPrice: 40, checkMember: true, warranty: "1 year", description: "Look closely" });
  const line = formatPriceMatch(odd);
  assert.match(line, /\[ODD\] Odd member/);
  assert.match(line, /Price \$200\.00/);
  assert.match(line, /Member \$40\.00/);
  assert.match(line, /CHECK MEMBER PRICE/);
  assert.match(line, /Warranty: 1 year/);
  const missing = formatPriceMatch(item({ code: "N", name: "No member", memberPrice: null, price: 10 }));
  assert.match(missing, /Member —/);
  assert.doesNotMatch(missing, /CHECK MEMBER PRICE/);
});

test("a short previous question is only a tie break until there are too few hits", () => {
  const items = [
    item({ code: "A", name: "Panel", category: "Panels" }),
    item({ code: "B", name: "Breaker", category: "Breakers" }),
  ];
  const withContext = matchPricebook(items, "how much is it", "panel");
  assert.ok(withContext.some((hit) => hit.code === "A"));
});

test("knowledge base prompt includes every seeded article under the cap, including Hatch", () => {
  const raw = JSON.parse(fs.readFileSync("seed/knowledge-base.json", "utf8")) as RawArticle[];
  const bots = JSON.parse(fs.readFileSync("seed/bots.json", "utf8")) as BotsFile;
  const articles: Article[] = [...cleanSeedArticles(raw), ...articlesFromBots(bots)].map((article, index) => ({
    ...article,
    id: String(index),
  }));
  const text = formatKnowledgeBase(articles);
  assert.ok(text.length <= 48_000);
  assert.match(text, /### What does the Hatch bot do\?/);
  assert.match(text, /lead texting and CRM/);
  assert.match(text, /Category: Bots/);
  assert.doesNotMatch(text, /DO WE WORK IN THE RAIN/);
  const pricebook = loadSeedPricebook();
  const prompt = buildSystemPrompt({
    articles,
    matches: matchPricebook(pricebook.items, "What's the price for a 200 amp panel?", null),
    discounts: pricebook.discounts,
    exportedAt: pricebook.exportedAt,
  });
  assert.match(prompt, /Answer ONLY from the KNOWLEDGE BASE/);
  assert.match(prompt, /\[NO_ANSWER\]/);
  assert.match(prompt, /PRICE BOOK MATCHES \(exported Dec 11, 2026\)/);
  assert.match(prompt, /Military \(5%\)/);
  assert.doesNotMatch(prompt, /\(no matching price book items\)/);
  const history = conversationHistory([
    { role: "assistant", content: "earlier" },
    { role: "user", content: "first" },
    { role: "assistant", content: "second" },
    { role: "user", content: "current" },
  ]);
  assert.equal(history[0]?.role, "user");
  assert.equal(history.at(-1)?.content, "current");
});

test("the no-answer token is stripped even when it arrives in pieces", () => {
  const gate = new AnswerGate();
  assert.equal(gate.push("[NO_"), "");
  assert.equal(gate.push("ANSWER]\nNot written down."), "Not written down.");
  assert.equal(gate.noAnswer, true);
  const plain = new AnswerGate();
  assert.equal(plain.push("Hello"), "Hello");
  assert.equal(plain.noAnswer, false);
  const exact = new AnswerGate();
  assert.equal(exact.push("[NO_ANSWER]"), "");
  assert.equal(exact.finish(), "");
  assert.equal(exact.noAnswer, true);
});

test("a long knowledge base is cut on an article boundary", () => {
  const articles: Article[] = Array.from({ length: 80 }, (_, index) => ({
    id: String(index),
    title: `Article ${index}`,
    category: "General",
    body: "x".repeat(1000),
    source: "",
    addedByName: "A",
    updatedAt: "2026-12-11T12:00:00.000Z",
  }));
  const text = formatKnowledgeBase(articles);
  assert.ok(text.length <= 48_000);
  assert.match(text, /### Article 0/);
  assert.doesNotMatch(text, /### Article 79/);
});
