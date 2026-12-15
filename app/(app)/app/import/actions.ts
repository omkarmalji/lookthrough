"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireWorkspace } from "@/lib/auth/session";
import { DEMO_READ_ONLY, isSampleWorkspace } from "@/lib/auth/demo";
import { withUser } from "@/lib/db/client";
import { instrumentType } from "@/lib/db/schema";
import { ensurePrivateInstruments, privateInstrumentKey, writeHoldingsCsv, saveManualPosition } from "@/lib/db/queries/imports";
import { matchWorkspace } from "@/lib/jobs/match-events";
import { mapRows, mapTemplateRows, searchInstrument } from "@/lib/imports/mapping";
import { brokers, importRow, MAX_ROWS, parseHoldingsCsv, type Review } from "@/lib/imports/csv";
import { parseConstituents } from "@/lib/imports/constituents";
import { generateStructured, models, llmAvailable } from "@/lib/llm/client";
import { EXTRACT_SYSTEM, extractUserPrompt } from "@/lib/llm/prompts/extract";
import { ConstituentExtraction } from "@/lib/llm/schemas";
import { istDateString } from "@/lib/format/dates";
import { casImportRows } from "@/lib/imports/cas";
import { refreshEstimates } from "@/lib/db/queries/estimates";

export async function reviewCsv(form: FormData): Promise<Review> {
  const { user, org } = await requireWorkspace();
  const file = form.get("file");
  if (!(file instanceof File) || !file.size || file.size > 750_000) return { source: "Generic", rows: [], errors: ["Choose a CSV under 750 KB."] };
  let content: string;
  // Excel's default CSV on Windows is not UTF-8; decoding it loosely would garble rupee signs and names.
  try { content = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()); }
  catch { return { source: "Generic", rows: [], errors: ["Save the file as CSV UTF-8 (in Excel: Save As, CSV UTF-8), then upload it again."] }; }
  const { source, rows, errors } = parseHoldingsCsv(content);
  if (!rows.length && !errors.length) errors.push("This file has no holdings.");
  const mapped = await withUser(user.id, (tx) => source === "Template" ? mapTemplateRows(tx, org.id, rows) : mapRows(tx, org.id, rows));
  return { source, rows: mapped, errors };
}

export async function findInstruments(query: string) {
  const { user, org } = await requireWorkspace();
  if (typeof query !== "string" || query.trim().length < 2) return [];
  return withUser(user.id, (tx) => searchInstrument(tx, org.id, query));
}

export async function reviewCas(form: FormData): Promise<Review> {
  const { user, org } = await requireWorkspace();
  const fail = (message: string): Review => ({ source: "CAS", rows: [], errors: [message] });
  const file = form.get("pdf");
  const password = form.get("password");
  if (!(file instanceof File) || file.size < 5 || file.size > 5 * 1024 * 1024 || typeof password !== "string" || Buffer.byteLength(password) > 512) {
    return fail("Choose an original CAS PDF under 5 MB and enter its password if required.");
  }
  let response: Response;
  try {
    const endpoint = new URL("/api/py/cas/parse", process.env.PY_SERVICE_URL || "http://127.0.0.1:8000");
    response = await fetch(endpoint, {
      method: "POST", body: file, cache: "no-store", signal: AbortSignal.timeout(25_000),
      headers: { "Content-Type": "application/pdf", "X-CAS-Password": Buffer.from(password).toString("base64") },
    });
  } catch { return fail("CAS parser is offline. Start the local CAS service or import a CSV."); }
  if (!response.ok) return fail("Could not open this statement. Check the password and use the original PDF from the issuer.");
  const data = casImportRows(await response.json().catch(() => null));
  if (!data?.rows.length) return fail("The statement did not contain any holdings with a quantity and valuation.");
  const rows = await withUser(user.id, async (tx) => {
    const mapped = await mapRows(tx, org.id, data.rows.flatMap((row) => row.keys.map((symbol) => ({ ...row, symbol }))));
    const byKey = new Map(mapped.map((row) => [row.symbol, row.instrument]));
    return data.rows.map(({ keys, ...row }) => ({ ...row, instrument: keys.map((key) => byKey.get(key)).find(Boolean) ?? null }));
  });
  return { source: "CAS", rows, errors: [], reviewWarning: data.reviewWarning };
}

export async function confirmImport(values: unknown) {
  const workspace = await requireWorkspace();
  if (isSampleWorkspace(workspace.org)) return DEMO_READ_ONLY;
  const result = z.object({
    source: z.enum(brokers),
    rows: z.array(importRow.extend({ instrumentId: z.uuid().optional(), private: z.boolean().optional() })).min(1).max(MAX_ROWS),
  }).refine((input) => input.rows.every((row) => !row.asOf || row.asOf <= istDateString()))
    .refine((input) => input.rows.every((row) => row.instrumentId || (input.source === "Template" && row.private && row.kind && row.label)))
    .refine((input) => input.source === "Template" || input.rows.every((row) => row.quantity !== null))
    .safeParse(values);
  if (!result.success) return { ok: false, message: "Review the rows and match every instrument before confirming." };
  const kept = result.data.rows.filter((row) => !row.instrumentId);
  const created = await ensurePrivateInstruments(workspace, kept.map((row) => ({ name: row.label!, kind: row.kind!, sector: row.sector })));
  const rows = result.data.rows.map((row) => ({ ...row, instrumentId: row.instrumentId ?? created.get(privateInstrumentKey(row.label!, row.kind!))! }));
  const saved = await writeHoldingsCsv(workspace, result.data.source, rows);
  if (!saved) return { ok: false, message: "Provide a client name for each row and select instruments visible to your workspace." };
  // Funds without a disclosed portfolio get an estimated look-through straight away (database only, no external calls).
  await refreshEstimates({ instrumentIds: [...new Set(rows.map((row) => row.instrumentId))] });
  await matchWorkspace(workspace.org.id, false);
  revalidatePath("/app", "layout");
  const privateNote = created.size ? ` ${created.size} kept as private instruments.` : "";
  return { ok: true, message: `Imported ${rows.length} holdings.${privateNote} Portfolio exposure is up to date.` };
}

function optionalNumber(value: FormDataEntryValue | null) {
  return value === "" || value === null ? null : Number(value);
}

const optionalId = z.string().trim().transform((value) => value || undefined).pipe(z.uuid().optional());
const position = z.object({
  name: z.string().trim().max(160), type: z.enum(instrumentType.enumValues),
  clientId: optionalId, existing: optionalId, clientName: z.string().trim().max(120).optional(),
  valueInr: z.number().nonnegative().nullable(), qty: z.number().positive().nullable(), avgCost: z.number().nonnegative().nullable(),
  asOf: z.iso.date(), acquiredOn: z.iso.date().nullable(),
  route: z.enum(["repatriable", "non_repatriable"]).nullable(),
  account: z.enum(["NRE", "NRO", "FCNR"]).nullable(),
}).refine((input) => input.asOf <= istDateString() && (!input.acquiredOn || input.acquiredOn <= input.asOf))
  .refine((input) => input.existing || (input.name && (input.valueInr !== null || input.qty !== null)));

export async function addManualPosition(form: FormData) {
  const workspace = await requireWorkspace();
  if (isSampleWorkspace(workspace.org)) return DEMO_READ_ONLY;
  const result = position.safeParse({
    name: form.get("name") ?? "", type: form.get("type") ?? "pms_strategy",
    clientId: form.get("clientId") ?? "", existing: form.get("existing") ?? "", clientName: form.get("clientName") || undefined,
    valueInr: optionalNumber(form.get("value")), qty: optionalNumber(form.get("quantity")), avgCost: optionalNumber(form.get("avgCost")),
    asOf: form.get("asOf"), acquiredOn: form.get("acquiredOn") || null, route: form.get("route") || null, account: form.get("account") || null,
  });
  if (!result.success) return { ok: false, message: "Check the instrument, dates and position values." };
  const raw = form.get("constituents");
  const parsed = parseConstituents(typeof raw === "string" ? raw.slice(0, 20_000) : "");
  if (!parsed.success) return { ok: false, message: "Use one symbol and weight per line. Combined weights must be 100% or less." };
  try {
    const instrumentId = await saveManualPosition(workspace, { ...result.data, constituentRows: parsed.data });
    if (instrumentId) await refreshEstimates({ instrumentIds: [instrumentId] });
  } catch (error) {
    return { ok: false, message: error instanceof Error && !("query" in error) ? error.message : "The position could not be saved." };
  }
  await matchWorkspace(workspace.org.id, false);
  revalidatePath("/app", "layout");
  return { ok: true, message: "Saved. Portfolio exposure is up to date." };
}

export async function extractConstituents(text: string) {
  const { org } = await requireWorkspace();
  if (isSampleWorkspace(org)) return DEMO_READ_ONLY;
  if (!llmAvailable()) return { ok: false, message: "AI extraction is unavailable. Paste symbols and weights to continue." };
  if (typeof text !== "string" || !text.trim() || text.length > 20_000) return { ok: false, message: "Paste a factsheet excerpt of up to 20,000 characters." };
  try {
    const response = await generateStructured({
      model: models.fast(), schema: ConstituentExtraction, system: EXTRACT_SYSTEM, user: extractUserPrompt(text),
    });
    const lines = response?.constituents.filter((item) => item.weight_pct > 0 && item.weight_pct <= 100)
      .slice(0, 50).map((item) => `${item.isin || item.name.replace(/[\r\n,]/g, " ")} ,${item.weight_pct}`).join("\n");
    return lines ? { ok: true, lines, message: "Review these weights before saving." }
      : { ok: false, message: "No constituents found. Try pasting symbols and weights directly." };
  } catch {
    return { ok: false, message: "Extraction failed. Paste symbols and weights directly." };
  }
}
