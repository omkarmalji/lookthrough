"use server";

import { and, eq, isNull, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { factorCategory, factors, instrumentConstituents, instrumentFactorExposures, instruments, instrumentType, unlistedQuotes } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import { stripDashes } from "@/lib/compliance/guard";
import { istDateString } from "@/lib/format/dates";

const direction = z.enum(["positive", "negative", "mixed"]);
const tagStatus = z.enum(["suggested", "approved", "rejected"]);

export async function reviewTag(form: FormData) {
  await requireAdmin();
  const result = z.object({
    instrumentId: z.uuid(), factorId: z.uuid(), direction,
    strength: z.coerce.number().int().min(1).max(3), rationale: z.string().trim().max(600), status: tagStatus,
  }).safeParse(Object.fromEntries(form));
  if (!result.success) redirect("/admin/tags?error=fields");
  const { instrumentId, factorId, ...values } = result.data;
  await getDb().update(instrumentFactorExposures).set({ ...values, rationale: stripDashes(values.rationale) }).where(and(
    eq(instrumentFactorExposures.instrumentId, instrumentId), eq(instrumentFactorExposures.factorId, factorId),
  ));
  revalidatePath("/app", "layout");
  redirect("/admin/tags?saved=tag");
}

export async function approveTags(form: FormData) {
  await requireAdmin();
  const keys = z.array(z.string().regex(/^[a-f0-9-]{36}:[a-f0-9-]{36}$/i)).min(1).max(100).safeParse(form.getAll("tag"));
  if (!keys.success) redirect("/admin/tags?error=selection");
  await getDb().transaction(async (tx) => {
    for (const key of new Set(keys.data)) {
      const [instrumentId, factorId] = key.split(":");
      if (!z.uuid().safeParse(instrumentId).success || !z.uuid().safeParse(factorId).success) continue;
      await tx.update(instrumentFactorExposures).set({ status: "approved" }).where(and(
        eq(instrumentFactorExposures.instrumentId, instrumentId), eq(instrumentFactorExposures.factorId, factorId),
        eq(instrumentFactorExposures.status, "suggested"),
      ));
    }
  });
  revalidatePath("/app", "layout");
  redirect("/admin/tags?saved=selected");
}

export async function saveFactor(form: FormData) {
  await requireAdmin();
  const values = z.object({
    id: z.uuid().optional(), slug: z.string().regex(/^[a-z][a-z0-9_]{2,60}$/),
    name: z.string().trim().min(2).max(100), category: z.enum(factorCategory.enumValues), description: z.string().trim().min(5).max(400),
  }).safeParse(Object.fromEntries(form));
  if (!values.success) redirect("/admin/factors?error=fields");
  const { id, ...record } = values.data;
  const normalized = { ...record, name: stripDashes(record.name), description: stripDashes(record.description) };
  let saved = false;
  try {
    if (id) await getDb().update(factors).set(normalized).where(eq(factors.id, id));
    else await getDb().insert(factors).values(normalized);
    saved = true;
  } catch {}
  if (!saved) redirect("/admin/factors?error=duplicate");
  revalidatePath("/app", "layout");
  redirect("/admin/factors?saved=yes");
}

export async function addQuote(form: FormData) {
  await requireAdmin();
  const result = z.object({
    id: z.uuid(), sourceName: z.string().trim().min(2).max(100), sourceUrl: z.url({ protocol: /^https?$/ }).optional(),
    price: z.coerce.number().positive(), observedOn: z.iso.date(),
  }).refine((value) => value.observedOn <= istDateString()).safeParse(Object.fromEntries(
    [...form.entries()].filter(([, value]) => value !== ""),
  ));
  if (!result.success) redirect("/admin/unlisted?error=fields");
  const { id, ...values } = result.data;
  const [instrument] = await getDb().select().from(instruments).where(and(
    eq(instruments.id, id), isNull(instruments.ownerOrgId), eq(instruments.type, "unlisted_equity"),
  ));
  if (!instrument) redirect("/admin/unlisted?error=instrument");
  await getDb().insert(unlistedQuotes).values({ ...values, sourceName: stripDashes(values.sourceName), instrumentId: id });
  revalidatePath("/app", "layout");
  redirect("/admin/unlisted?saved=yes");
}

export async function addInstrument(form: FormData) {
  await requireAdmin();
  const result = z.object({
    name: z.string().trim().min(2).max(160), type: z.enum(instrumentType.enumValues),
    isin: z.string().trim().regex(/^[A-Za-z]{2}[A-Za-z0-9]{10}$/).optional(),
    nseSymbol: z.string().trim().max(30).optional(), bseCode: z.string().trim().regex(/^\d{6}$/).optional(),
    amfiCode: z.string().trim().regex(/^\d{4,9}$/).optional(),
    sector: z.string().trim().max(100).optional(), industry: z.string().trim().max(100).optional(),
  }).safeParse(Object.fromEntries([...form.entries()].filter(([, value]) => value !== "")));
  if (!result.success) redirect("/admin/instruments?error=fields");
  const { isin, nseSymbol, ...values } = result.data;
  let saved = false;
  try {
    const db = getDb();
    const [row] = await db.insert(instruments).values({
      ...values, name: stripDashes(values.name), isin: isin?.toUpperCase(), nseSymbol: nseSymbol?.toUpperCase(),
    }).onConflictDoNothing().returning({ id: instruments.id });
    saved = Boolean(row);
  } catch {}
  redirect(saved ? "/admin/instruments?saved=yes" : "/admin/instruments?error=duplicate");
}

export async function uploadDisclosure(payload: unknown) {
  await requireAdmin();
  const result = z.object({
    parent: z.uuid(), asOf: z.iso.date(), rows: z.array(z.object({ key: z.string().trim().min(1).max(160), weight: z.number().positive().max(100) })).min(1).max(200),
  }).refine((input) => input.asOf <= istDateString() && input.rows.reduce((sum, row) => sum + row.weight, 0) <= 100.000001).safeParse(payload);
  if (!result.success) return { ok: false, message: "Check the date and column mapping. Total weight must be 100% or less." };
  const { parent, asOf, rows } = result.data;
  const db = getDb();
  const [instrument] = await db.select().from(instruments).where(and(eq(instruments.id, parent), isNull(instruments.ownerOrgId), eq(instruments.type, "mf")));
  if (!instrument) return { ok: false, message: "Select a mutual fund in the shared instrument list." };
  const universe = await db.select().from(instruments).where(isNull(instruments.ownerOrgId));
  const byIsin = new Map(universe.filter((item) => item.isin).map((item) => [item.isin, item.id]));
  const bySymbol = new Map(universe.filter((item) => item.nseSymbol).map((item) => [item.nseSymbol, item.id]));
  const byName = new Map(universe.map((item) => [item.name.toUpperCase(), item.id]));
  const weights = new Map<string, number>();
  for (const row of rows) {
    const key = row.key.toUpperCase();
    const instrumentId = byIsin.get(key) ?? bySymbol.get(key) ?? byName.get(key);
    if (!instrumentId || instrumentId === parent) return { ok: false, message: `Could not map ${row.key}. Use a listed symbol or ISIN.` };
    weights.set(instrumentId, (weights.get(instrumentId) ?? 0) + row.weight);
  }
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${parent}, 4))`);
    await tx.delete(instrumentConstituents).where(and(eq(instrumentConstituents.parentInstrumentId, parent), eq(instrumentConstituents.asOf, asOf)));
    await tx.insert(instrumentConstituents).values([...weights].map(([childInstrumentId, weightPct]) => ({
      parentInstrumentId: parent, childInstrumentId, weightPct, asOf, source: "amc_disclosure" as const,
    })));
  });
  revalidatePath("/app", "layout");
  return { ok: true, message: `Saved ${weights.size} constituents. Run Match and refresh cards to update impact cards.` };
}
