import type { Discount, PriceItem } from "./types";

export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportError";
  }
}

export type ParsedImport =
  | { kind: "services"; source: string; exportedAt: string; items: PriceItem[] }
  | { kind: "discounts"; source: string; discounts: Discount[] }
  | {
      kind: "workbook";
      source: string;
      exportedAt: string;
      items: PriceItem[];
      /** null when the workbook has no DiscountsAndFees sheet, so the current discounts stay. */
      discounts: Discount[] | null;
    };

const WARRANTY_BOILERPLATE =
  "On all Equipment And Labor Unless Specifically Stated by the Manufacturer.";

export function normalizeServiceCategory(raw: string): string {
  let line = String(raw ?? "").split(/\r?\n/)[0] ?? "";
  line = line.replace(/\(TPT\)/gi, "");
  line = line.replace(/\s*>\s*/g, " > ");
  line = line.replace(/\s+/g, " ").trim();
  return line || "Uncategorized";
}

export function cleanImportedText(raw: string, max?: number): string {
  let text = String(raw ?? "");
  text = text.replace(/<[^>]+>/g, " ");
  text = text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'");
  text = text.replace(/\s+/g, " ").trim();
  if (max != null && text.length > max) text = text.slice(0, max).trim();
  return text;
}

export function cleanWarranty(raw: string): string {
  if (!raw) return "";
  const pattern = WARRANTY_BOILERPLATE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return cleanImportedText(raw.replace(new RegExp(pattern, "ig"), " "));
}

export function isActiveFlag(value: unknown): boolean {
  const s = String(value ?? "").trim().toLowerCase();
  return s === "1" || s === "true" || s === "yes" || s === "y" || s === "active";
}

export function roundMoney(n: number): number {
  return Math.round(n * 100) / 100;
}

export function exportDateFromFilename(filename: string, now = new Date()): string {
  const base = filename.split(/[/\\]/).pop() ?? filename;
  const match = base.match(/(\d{4})-(\d{2})-(\d{2})(?:T(\d{2})[_:](\d{2})[_:](\d{2}))?/);
  if (!match) return now.toISOString();
  if (match[4]) return `${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}:${match[6]}.000Z`;
  return `${match[1]}-${match[2]}-${match[3]}T12:00:00.000Z`;
}

export function parseCsv(text: string): string[][] {
  let src = text;
  if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"';
          i++;
          continue;
        }
        quoted = false;
        continue;
      }
      cell += ch;
      continue;
    }
    if (ch === '"') {
      quoted = true;
      continue;
    }
    if (ch === ",") {
      row.push(cell);
      cell = "";
      continue;
    }
    if (ch === "\r") continue;
    if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      continue;
    }
    cell += ch;
  }
  if (cell.length || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

function headerKey(header: string): string {
  return header.trim().toLowerCase();
}

function findHeader(headers: string[], ...names: string[]): string | null {
  const map = new Map(headers.map((h) => [headerKey(h), h]));
  for (const name of names) {
    const found = map.get(name.toLowerCase());
    if (found) return found;
  }
  return null;
}

function asText(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  if (typeof value === "boolean") return value ? "true" : "false";
  return String(value);
}

function money(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;
  const n = Number(s.replace(/[$,]/g, ""));
  if (!Number.isFinite(n)) return null;
  return roundMoney(n);
}

function memberLooksWrong(price: number, member: number | null): boolean {
  return member != null && price > 0 && member < price * 0.5;
}

function usesStaticModel(headers: string[]): boolean {
  const keys = new Set(headers.map(headerKey));
  return keys.has("usestaticprice") || keys.has("staticprice") || keys.has("category.name");
}

export function servicesFromTable(headers: string[], records: Record<string, unknown>[]): PriceItem[] {
  const codeKey = findHeader(headers, "code");
  const nameKey = findHeader(headers, "name", "display name");
  const categoryKey = findHeader(headers, "category.name", "category");
  const descriptionKey = findHeader(headers, "description");
  const warrantyKey = findHeader(headers, "warranty description");
  const activeKey = findHeader(headers, "active");
  const staticModel = usesStaticModel(headers);
  const useStaticKey = findHeader(headers, "usestaticprice");
  const staticPriceKey = findHeader(headers, "staticprice");
  const staticMemberKey = findHeader(headers, "staticmemberprice");
  const dynamicKey = findHeader(headers, "dynamicprice(readonly)", "dynamicprice", "dynamic price");
  const priceKey = findHeader(headers, "price");
  const memberKey = findHeader(headers, "member price", "memberprice");

  const items: PriceItem[] = [];
  for (const record of records) {
    if (activeKey && !isActiveFlag(record[activeKey])) continue;
    const code = asText(codeKey ? record[codeKey] : "").trim();
    const name = asText(nameKey ? record[nameKey] : "").trim();
    if (!code && !name) continue;

    let price: number | null;
    let member: number | null;
    if (staticModel) {
      const useStatic = useStaticKey ? isActiveFlag(record[useStaticKey]) : false;
      if (useStatic) {
        price = money(asText(staticPriceKey ? record[staticPriceKey] : ""));
        const memberRaw = money(asText(staticMemberKey ? record[staticMemberKey] : ""));
        member = memberRaw == null ? null : memberRaw;
      } else {
        price = money(asText(dynamicKey ? record[dynamicKey] : "")) ?? money(asText(priceKey ? record[priceKey] : ""));
        member = null;
      }
    } else {
      price = money(asText(priceKey ? record[priceKey] : ""));
      const memberRaw = money(asText(memberKey ? record[memberKey] : ""));
      // This ServiceTitan CSV writes an unset member price as 0.
      member = memberRaw == null || memberRaw === 0 ? null : memberRaw;
    }
    if (price == null) continue;

    const description = cleanImportedText(asText(descriptionKey ? record[descriptionKey] : ""), 400);
    const warranty = cleanWarranty(asText(warrantyKey ? record[warrantyKey] : ""));
    items.push({
      code: code || name,
      name: name || code,
      category: normalizeServiceCategory(asText(categoryKey ? record[categoryKey] : "")),
      price,
      memberPrice: member,
      description,
      warranty,
      checkMember: memberLooksWrong(price, member),
      sortKey: 0,
    });
  }

  items.sort((a, b) => a.category.localeCompare(b.category) || a.code.localeCompare(b.code) || a.name.localeCompare(b.name));
  items.forEach((item, index) => {
    item.sortKey = index;
  });
  return items;
}

function roundPct(amount: number): number {
  return Math.round(amount * 1000) / 10;
}

export function discountsFromTable(headers: string[], records: Record<string, unknown>[]): Discount[] {
  const activeKey = findHeader(headers, "active");
  const nameKey = findHeader(headers, "display name", "name");
  const codeKey = findHeader(headers, "code");
  const descriptionKey = findHeader(headers, "description");
  const typeKey = findHeader(headers, "amount type", "amounttype");
  const amountKey = findHeader(headers, "amount");
  const discounts: Discount[] = [];
  for (const record of records) {
    if (activeKey && !isActiveFlag(record[activeKey])) continue;
    const name = asText(nameKey ? record[nameKey] : "").trim();
    const code = asText(codeKey ? record[codeKey] : "").trim();
    if (!name && !code) continue;
    const amount = Number(asText(amountKey ? record[amountKey] : "").replace(/[$,]/g, ""));
    const amountType = asText(typeKey ? record[typeKey] : "").trim().toLowerCase();
    let pct: number | null = null;
    let amt: number | null = null;
    if (Number.isFinite(amount)) {
      if (amountType === "%" || amountType === "percentage" || amountType === "percent") pct = roundPct(amount);
      else amt = roundMoney(amount);
    }
    discounts.push({
      name: name || code,
      code,
      pct,
      amt,
      description: cleanImportedText(asText(descriptionKey ? record[descriptionKey] : "")),
    });
  }
  return discounts;
}

function recordsFromCsv(text: string): { headers: string[]; records: Record<string, unknown>[] } | null {
  const table = parseCsv(text);
  if (!table.length) return null;
  const headers = table[0].map((h) => h.trim());
  const records = table.slice(1).map((row) => {
    const record: Record<string, unknown> = {};
    headers.forEach((header, index) => {
      record[header] = row[index] ?? "";
    });
    return record;
  });
  return { headers, records };
}

function looksLikeServices(headers: string[]): boolean {
  const keys = new Set(headers.map(headerKey));
  return keys.has("price") || keys.has("staticprice") || keys.has("usestaticprice");
}

function looksLikeDiscounts(headers: string[]): boolean {
  const keys = new Set(headers.map(headerKey));
  return keys.has("amount type") || keys.has("amounttype");
}

export function parseCsvText(filename: string, text: string, now = new Date()): ParsedImport {
  const parsed = recordsFromCsv(text);
  if (!parsed) throw new ImportError("This file isn't a ServiceTitan services or discounts export.");
  const source = filename.split(/[/\\]/).pop() || filename;
  if (looksLikeServices(parsed.headers)) {
    const items = servicesFromTable(parsed.headers, parsed.records);
    if (!items.length) throw new ImportError("No active services found in this file.");
    return { kind: "services", source, exportedAt: exportDateFromFilename(source, now), items };
  }
  if (looksLikeDiscounts(parsed.headers)) {
    return { kind: "discounts", source, discounts: discountsFromTable(parsed.headers, parsed.records) };
  }
  throw new ImportError("This file isn't a ServiceTitan services or discounts export.");
}
