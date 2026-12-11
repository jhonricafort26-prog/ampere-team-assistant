import { ERRORS } from "@/lib/errors";
import { ImportError, type ParsedImport } from "@/lib/pricebook";
import { parsePricebookUpload } from "@/lib/pricebook-file";
import { canUploadPricebook } from "@/lib/roles";
import { getSession } from "@/lib/session";
import { loadPricebook, saveDiscountList, saveServices } from "@/lib/store";
import type { Discount } from "@/lib/types";

export const runtime = "nodejs";
export const maxDuration = 60;

async function discountsFor(parsed: ParsedImport): Promise<Discount[]> {
  if (parsed.kind === "discounts") return parsed.discounts;
  if (parsed.kind === "workbook" && parsed.discounts) return parsed.discounts;
  const current = await loadPricebook();
  return current.meta.discounts;
}

export async function POST(request: Request) {
  const user = await getSession();
  if (!user) return Response.json({ code: "session_expired", message: ERRORS.sessionExpired }, { status: 401 });
  if (!canUploadPricebook(user.role)) {
    return Response.json({ error: "Only an owner can upload a price book." }, { status: 403 });
  }
  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return Response.json({ error: "Choose a .xlsx or .csv file." }, { status: 400 });
  if (file.size > 15 * 1024 * 1024) return Response.json({ error: "That file is too large." }, { status: 400 });

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => controller.enqueue(encoder.encode(`${JSON.stringify(payload)}\n`));
      try {
        send({ message: "Reading…" });
        const buffer = Buffer.from(await file.arrayBuffer());
        const parsed = parsePricebookUpload(file.name, buffer);
        if (parsed.kind === "discounts") {
          send({ message: "Saving…" });
          await saveDiscountList(user, parsed.discounts, parsed.source);
          send({
            done: true,
            message: `Discounts updated from ${parsed.source}.`,
          });
          return;
        }
        const discounts = await discountsFor(parsed);
        await saveServices(user, parsed.items, discounts, parsed.source, parsed.exportedAt, (message) => send({ message }));
        send({
          done: true,
          count: parsed.items.length,
          message: `Price book updated: ${parsed.items.length} services from ${parsed.source}.`,
        });
      } catch (error) {
        const message =
          error instanceof ImportError
            ? error.message
            : error instanceof Error
              ? error.message
              : "The upload didn't work. Try the file again.";
        send({ error: message });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache, no-transform" },
  });
}
