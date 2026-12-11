import assert from "node:assert/strict";
import test from "node:test";
import { openDatabase, insertArticle, updateArticle, deleteArticle, listGaps, insertGap, seedAll } from "./local-db";
import type { SessionUser } from "./types";

const employee: SessionUser = { id: "emp", name: "Demo Employee", email: "", role: "employee" };
const manager: SessionUser = { id: "mgr", name: "Demo Manager", email: "", role: "manager" };

test("editing keeps the original author and employees cannot delete", () => {
  const db = openDatabase(":memory:");
  const created = insertArticle(db, employee, {
    title: "Where are the panel schedules?",
    category: "Office",
    body: "Ask the office.",
    source: "Office",
  });
  assert.equal(created.addedByName, "Demo Employee");
  const updated = updateArticle(db, manager, created.id, {
    title: "Where are the panel schedules?",
    category: "Office",
    body: "They are in the office binder.",
    source: "Office",
  });
  assert.equal(updated.addedByName, "Demo Employee");
  assert.equal(updated.body, "They are in the office binder.");
  assert.throws(() => deleteArticle(db, employee, created.id), /manager/);
  deleteArticle(db, manager, created.id);
  assert.equal(listGaps(db, employee), null);
  insertGap(db, "Do we work on doorbells?");
  assert.equal(listGaps(db, manager)?.length, 1);
});

test("an empty database seeds the knowledge base, bots, and active price book", () => {
  const db = openDatabase(":memory:");
  seedAll(db);
  const articles = db.prepare("select count(*) as n from kb_articles").get() as { n: number };
  const bots = db.prepare("select count(*) as n from kb_articles where category = 'Bots'").get() as { n: number };
  const services = db.prepare("select count(*) as n from pricebook_items").get() as { n: number };
  const meta = db.prepare("select count, source from pricebook_meta where id = 1").get() as { count: number; source: string };
  assert.equal(Number(articles.n), 63);
  assert.equal(Number(bots.n), 25);
  assert.equal(Number(services.n), 609);
  assert.equal(Number(meta.count), 609);
  assert.equal(meta.source, "Ampere_Pricebook_services_2026-12-11.csv");
});
