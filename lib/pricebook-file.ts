import * as XLSX from "xlsx";
import {
  ImportError,
  discountsFromTable,
  exportDateFromFilename,
  parseCsvText,
  servicesFromTable,
  type ParsedImport,
} from "./pricebook";

function sheetMatrix(sheet: XLSX.WorkSheet): { headers: string[]; records: Record<string, unknown>[] } {
  const matrix = XLSX.utils.sheet_to_json<(string | number | boolean | null)[]>(sheet, {
    header: 1,
    raw: true,
    defval: "",
    blankrows: false,
  });
  const [headerRow, ...body] = matrix;
  const headers = (headerRow ?? []).map((cell) => String(cell ?? "").trim());
  const records = body
    .filter((row) => row.some((cell) => String(cell ?? "").trim() !== ""))
    .map((row) => {
      const record: Record<string, unknown> = {};
      headers.forEach((header, index) => {
        if (header) record[header] = row[index] ?? "";
      });
      return record;
    });
  return { headers, records };
}

function sheetByName(workbook: XLSX.WorkBook, name: string): XLSX.WorkSheet | null {
  const found = workbook.SheetNames.find((sheet) => sheet.trim().toLowerCase() === name.toLowerCase());
  return found ? workbook.Sheets[found] : null;
}

export function parsePricebookUpload(filename: string, buffer: Buffer, now = new Date()): ParsedImport {
  const lower = filename.toLowerCase();
  const isZip = buffer.length >= 2 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  if (lower.endsWith(".csv") || (!lower.endsWith(".xlsx") && !lower.endsWith(".xlsm") && !isZip)) {
    return parseCsvText(filename, buffer.toString("utf8"), now);
  }

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: "buffer", cellDates: false });
  } catch {
    throw new ImportError("That file couldn't be read. Export the price book from ServiceTitan as .xlsx or .csv.");
  }

  const services = sheetByName(workbook, "Services");
  if (!services) {
    throw new ImportError("This file has no Services sheet. Export the full price book from ServiceTitan.");
  }
  const serviceTable = sheetMatrix(services);
  const items = servicesFromTable(serviceTable.headers, serviceTable.records);
  if (!items.length) throw new ImportError("No active services found in this file.");

  const discountsSheet = sheetByName(workbook, "DiscountsAndFees");
  const discounts = discountsSheet
    ? discountsFromTable(sheetMatrix(discountsSheet).headers, sheetMatrix(discountsSheet).records)
    : null;
  const source = filename.split(/[/\\]/).pop() || filename;
  return {
    kind: "workbook",
    source,
    exportedAt: exportDateFromFilename(source, now),
    items,
    discounts,
  };
}
