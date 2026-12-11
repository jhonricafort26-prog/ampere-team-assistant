import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import * as XLSX from "xlsx";
import {
  cleanImportedText,
  cleanWarranty,
  exportDateFromFilename,
  normalizeServiceCategory,
  parseCsvText,
} from "./pricebook";
import { parsePricebookUpload } from "./pricebook-file";

test("category, description, and warranty cleanup", () => {
  assert.equal(normalizeServiceCategory("Service and Repair(TPT) > Qmerit(TPT)"), "Service and Repair > Qmerit");
  assert.equal(normalizeServiceCategory("Foo(TPT)\n> Bar"), "Foo");
  assert.equal(normalizeServiceCategory("   "), "Uncategorized");
  assert.equal(cleanImportedText("<p>Hello&nbsp;there</p> &amp; co"), "Hello there & co");
  assert.equal(cleanImportedText("x".repeat(500), 400).length, 400);
  assert.equal(
    cleanWarranty("2 years. On all Equipment And Labor Unless Specifically Stated by the Manufacturer."),
    "2 years.",
  );
  assert.equal(exportDateFromFilename("Ampere_Pricebook_services_2026-12-11.csv"), "2026-12-11T12:00:00.000Z");
  assert.equal(exportDateFromFilename("Pricebook_2026-11-02T10_17_55.xlsx"), "2026-11-02T10:17:55.000Z");
});

test("Dec 11 service export keeps 609 active services and the known gaps", () => {
  const text = fs.readFileSync("seed/pricebook/Ampere_Pricebook_services_2026-12-11.csv", "utf8");
  const parsed = parseCsvText("Ampere_Pricebook_services_2026-12-11.csv", text);
  assert.equal(parsed.kind, "services");
  if (parsed.kind !== "services") return;
  const { items } = parsed;
  assert.equal(items.length, 609);
  assert.equal(items.filter((item) => item.price !== 0 && item.memberPrice == null).length, 374);
  assert.equal(items.filter((item) => item.price === 0).length, 35);
  assert.equal(items.filter((item) => item.category === "Uncategorized").length, 41);
  assert.equal(items.filter((item) => item.memberPrice == null && item.checkMember).length, 0);
  assert.ok(items.every((item) => item.description.length <= 400));
  assert.ok(items.every((item) => !item.category.includes("(TPT)")));
  assert.ok(items.every((item) => item.checkMember === (item.memberPrice != null && item.price > 0 && item.memberPrice < item.price * 0.5)));
  const maintenance = items.find((item) => item.code === "E1123");
  assert.equal(maintenance?.price, 0);
  assert.equal(maintenance?.memberPrice, null);
  assert.ok(items.some((item) => item.name.includes("Tesla PowerWall") && item.price === 0));
  assert.ok(items.some((item) => /qmerit lyriq/i.test(item.name) && item.price === 0));
  for (let i = 1; i < items.length; i++) {
    const order =
      items[i - 1].category.localeCompare(items[i].category) ||
      items[i - 1].code.localeCompare(items[i].code) ||
      items[i - 1].name.localeCompare(items[i].name);
    assert.ok(order <= 0);
  }
});

test("discount export keeps the 8 active discounts", () => {
  const text = fs.readFileSync("seed/pricebook/Ampere_Pricebook_discounts-and-fees_2026-12-11.csv", "utf8");
  const parsed = parseCsvText("Ampere_Pricebook_discounts-and-fees_2026-12-11.csv", text);
  assert.equal(parsed.kind, "discounts");
  if (parsed.kind !== "discounts") return;
  assert.equal(parsed.discounts.length, 8);
  const byCode = Object.fromEntries(parsed.discounts.map((discount) => [discount.code, discount]));
  assert.equal(byCode["5% Military"].pct, 5);
  assert.equal(byCode["5% Military"].name, "Military");
  assert.equal(byCode["10% Friends & Family"].pct, 10);
  assert.equal(byCode["20% Discount"].pct, 20);
  assert.equal(byCode["5% Senior"].pct, 5);
  assert.equal(byCode["10% Senior"].pct, 10);
  assert.ok(parsed.discounts.every((discount) => discount.pct != null && discount.amt == null));
});

test("xlsx importer follows the ServiceTitan workbook rules", () => {
  const workbook = XLSX.utils.book_new();
  const services = XLSX.utils.aoa_to_sheet([
    ["Active", "UseStaticPrice", "StaticPrice", "StaticMemberPrice", "DynamicPrice(ReadOnly)", "Code", "Name", "Category.Name", "Description", "Warranty Description"],
    [0, 1, 10, 10, 10, "SKIP", "Skip", "Nope", "no", ""],
    [1, 1, 200, 50, 1, "P1", "Panel", "Panels(TPT)", "<b>Hi</b>", "2 years. On all Equipment And Labor Unless Specifically Stated by the Manufacturer."],
    [1, 0, 999, 10, 80, "D1", "Dynamic job", "Electrical", "Dyn", ""],
    ["true", 1, 10, 0, 0, "Z1", "Zero member", "Electrical", "", ""],
  ]);
  const discounts = XLSX.utils.aoa_to_sheet([
    ["Active", "Name", "Code", "Description", "AmountType", "Amount"],
    [1, "Military", "M", "Thanks", "%", 0.05],
    [0, "Old", "O", "No", "%", 0.2],
  ]);
  XLSX.utils.book_append_sheet(workbook, services, "Services");
  XLSX.utils.book_append_sheet(workbook, discounts, "DiscountsAndFees");
  const buffer = XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }) as Buffer;
  const parsed = parsePricebookUpload("Pricebook_2026-11-02T10_17_55.xlsx", buffer);
  assert.equal(parsed.kind, "workbook");
  if (parsed.kind !== "workbook") return;
  assert.equal(parsed.exportedAt, "2026-11-02T10:17:55.000Z");
  assert.equal(parsed.items.length, 3);
  const panel = parsed.items.find((item) => item.code === "P1");
  assert.equal(panel?.price, 200);
  assert.equal(panel?.memberPrice, 50);
  assert.equal(panel?.checkMember, true);
  assert.equal(panel?.category, "Panels");
  assert.equal(panel?.description, "Hi");
  assert.equal(panel?.warranty, "2 years.");
  const dynamic = parsed.items.find((item) => item.code === "D1");
  assert.equal(dynamic?.price, 80);
  assert.equal(dynamic?.memberPrice, null);
  const zero = parsed.items.find((item) => item.code === "Z1");
  assert.equal(zero?.memberPrice, 0);
  assert.equal(zero?.checkMember, true);
  assert.equal(parsed.discounts?.length, 1);
  assert.equal(parsed.discounts?.[0].pct, 5);

  const empty = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(empty, XLSX.utils.aoa_to_sheet([["A"]]), "Other");
  assert.throws(
    () => parsePricebookUpload("bad.xlsx", XLSX.write(empty, { type: "buffer", bookType: "xlsx" }) as Buffer),
    /This file has no Services sheet/,
  );
});
