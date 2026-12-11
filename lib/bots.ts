import { dateOnlyToIso } from "./format";
import type { SeedArticle } from "./types";

export type BotRecord = {
  name: string;
  summary: string;
};

export type BotsFile = {
  category?: string;
  source: string;
  addedByName: string;
  updated: string;
  closingNote?: string;
  bots: BotRecord[];
  omitted?: { name: string; reason: string }[];
};

export function articlesFromBots(file: BotsFile): SeedArticle[] {
  const category = (file.category || "Bots").trim() || "Bots";
  const note = (file.closingNote || "").trim();
  const updatedAt = dateOnlyToIso(file.updated);
  return file.bots.map((bot) => {
    const name = bot.name.trim();
    const summary = bot.summary.trim();
    const title = `What does the ${name} bot do?`;
    if (title.length > 120) {
      throw new Error(`Bot article title is longer than 120 characters: ${title}`);
    }
    if (category.length > 40) {
      throw new Error(`Bot category is longer than 40 characters: ${category}`);
    }
    return {
      title,
      category,
      body: note ? `${summary}\n\n${note}` : summary,
      source: file.source.trim(),
      addedByName: file.addedByName.trim(),
      updatedAt,
    };
  });
}
