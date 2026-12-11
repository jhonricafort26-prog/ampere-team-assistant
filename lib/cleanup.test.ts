import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { articlesFromBots, type BotsFile } from "./bots";
import { cleanSeedArticles, type RawArticle } from "./cleanup";

const raw = JSON.parse(fs.readFileSync("seed/knowledge-base.json", "utf8")) as RawArticle[];
const bots = JSON.parse(fs.readFileSync("seed/bots.json", "utf8")) as BotsFile;

test("section 9 cleanup keeps the Nov 30 mobile home article and drops the test entry", () => {
  const articles = cleanSeedArticles(raw);
  assert.equal(articles.length, 38);
  assert.equal(articles.filter((article) => article.title.toLowerCase().includes("mobile home")).length, 1);
  const mobile = articles.find((article) => article.title.toLowerCase().includes("mobile home"));
  assert.ok(mobile);
  assert.match(mobile.body.toLowerCase(), /rv/);
  assert.match(mobile.body.toLowerCase(), /manufactured housing license/);
  assert.equal(mobile.category, "Customer Service");
  assert.equal(mobile.updatedAt.startsWith("2026-11-30"), true);
  assert.equal(
    articles.some((article) => article.title.toLowerCase().includes("rain") || article.category === "TEST"),
    false,
  );
  for (const title of [
    "Appliance repair",
    "Do we do track lighting?",
    "Do we service Pioche?",
    "Do we work in Reno?",
    "Who do we refer for drywall?",
  ]) {
    assert.equal(articles.find((article) => article.title === title)?.category, "Customer Service");
  }
  assert.equal(
    articles.some((article) => article.category !== "Customer Service" && article.category.toLowerCase() === "customer service"),
    false,
  );
});

test("bot seed is one article per Ampere bot and leaves personal bots out", () => {
  const articles = articlesFromBots(bots);
  assert.equal(articles.length, 25);
  assert.ok(articles.every((article) => article.category === "Bots"));
  assert.ok(articles.every((article) => article.addedByName === "Jhon Marc Ricafort"));
  assert.ok(articles.every((article) => article.title.startsWith("What does the ") && article.title.endsWith(" bot do?")));
  const hatch = articles.find((article) => article.title.includes("Hatch"));
  assert.match(hatch?.body ?? "", /lead texting and CRM/);
  for (const name of ["Lead Sources", "Leads & Calls", "Ops & Scheduling", "Marketing & Team", "Wins Shoutouts / Ampbot"]) {
    const article = articles.find((item) => item.title === `What does the ${name} bot do?`);
    assert.match(article?.body ?? "", /^Job not documented yet\.|^A shared bot \(Ampbot\)\. Job not documented yet\./);
  }
  const titles = articles.map((article) => article.title).join("\n");
  assert.equal(/Gina|Christine|ApplyPilot|eggbot|Motion Graphics/.test(titles), false);
  assert.equal(cleanSeedArticles(raw).length + articles.length, 63);
});
