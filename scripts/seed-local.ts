import fs from "node:fs";
import path from "node:path";
import { seedAll, openDatabase } from "../lib/local-db";

const file = path.join(process.cwd(), ".data", "assistant.db");
if (fs.existsSync(file)) fs.rmSync(file);
for (const suffix of ["-wal", "-shm"]) {
  if (fs.existsSync(file + suffix)) fs.rmSync(file + suffix);
}
const db = openDatabase(file);
seedAll(db);
const articles = db.prepare("select count(*) as n from kb_articles").get() as { n: number };
const services = db.prepare("select count as n from pricebook_meta where id = 1").get() as { n: number };
console.log(`Local database ready: ${articles.n} articles, ${services.n} services.`);
console.log(file);
