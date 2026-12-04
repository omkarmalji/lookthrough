import { and, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { getDb, type DbOrTx } from "@/lib/db/client";
import { holdings, instrumentConstituents, instruments } from "@/lib/db/schema";
import { BUCKETS, INDICES, estimatePlan, type BucketKey, type IndexKey } from "@/lib/engine/estimate";
import { istDateString } from "@/lib/format/dates";

const POOLED = ["mf", "etf", "pms_strategy", "aif"] as const;

export const indexNodeName = (key: IndexKey) => `${INDICES[key].name} index (estimated weights)`;

/** Find or create the shared index and asset class nodes. Raw connection only. */
export async function ensureNodes(db: DbOrTx) {
  const wanted = [
    ...Object.keys(INDICES).map((key) => ({ key: `index:${key}`, name: indexNodeName(key as IndexKey), type: "other" as const, sector: null as string | null })),
    ...Object.entries(BUCKETS).map(([key, value]) => ({ key: `bucket:${key}`, name: value.name, type: value.type, sector: value.sector as string | null })),
  ];
  const existing = await db.select({ id: instruments.id, name: instruments.name }).from(instruments)
    .where(and(eq(instruments.synthetic, true), isNull(instruments.ownerOrgId)));
  const byName = new Map(existing.map((row) => [row.name, row.id]));
  const missing = wanted.filter((item) => !byName.has(item.name));
  if (missing.length) {
    const created = await db.insert(instruments).values(missing.map((item) => ({
      name: item.name, type: item.type, sector: item.sector, synthetic: true, ownerOrgId: null,
    }))).returning({ id: instruments.id, name: instruments.name });
    for (const row of created) byName.set(row.name, row.id);
  }
  return new Map(wanted.map((item) => [item.key, byName.get(item.name)!]));
}

/**
 * Writes estimated look-through for pooled holdings that have no disclosed portfolio. Reads the
 * database only, so it is safe to run after every import. Funds with any real disclosure are skipped,
 * and an index without synced constituents falls back to NIFTY 500 and then to an asset class.
 */
export async function refreshEstimates(options: { instrumentIds?: string[] } = {}, db: DbOrTx = getDb()) {
  if (options.instrumentIds && !options.instrumentIds.length) return { estimated: 0 };
  const nodes = await ensureNodes(db);
  const funds = await db.select({ id: instruments.id, name: instruments.name, type: instruments.type, category: instruments.industry, benchmark: instruments.benchmark })
    .from(instruments).where(and(
      inArray(instruments.type, [...POOLED]), eq(instruments.synthetic, false),
      options.instrumentIds ? inArray(instruments.id, options.instrumentIds) : sql`exists (select 1 from ${holdings} h where h.instrument_id = ${instruments.id})`,
      sql`not exists (select 1 from ${instrumentConstituents} c where c.parent_instrument_id = ${instruments.id} and c.source <> 'estimate')`,
    ));
  if (!funds.length) return { estimated: 0 };
  const populated = new Set((await db.selectDistinct({ id: instrumentConstituents.parentInstrumentId }).from(instrumentConstituents)
    .where(inArray(instrumentConstituents.parentInstrumentId, Object.keys(INDICES).map((key) => nodes.get(`index:${key}`)!)))).map((row) => row.id));
  const asOf = istDateString();
  const rows = funds.flatMap((fund) => {
    const merged = new Map<string, number>();
    for (const part of estimatePlan(fund).parts) {
      let child: string;
      if ("index" in part) {
        const node = nodes.get(`index:${part.index}`)!;
        const fallback = nodes.get("index:nifty500")!;
        child = populated.has(node) ? node : populated.has(fallback) ? fallback : nodes.get(`bucket:${"indianEquity" satisfies BucketKey}`)!;
      } else child = nodes.get(`bucket:${part.bucket}`)!;
      merged.set(child, (merged.get(child) ?? 0) + part.weightPct);
    }
    return [...merged].map(([childInstrumentId, weightPct]) => ({ parentInstrumentId: fund.id, childInstrumentId, weightPct, asOf, source: "estimate" as const }));
  });
  const ids = funds.map((fund) => fund.id);
  await db.delete(instrumentConstituents).where(and(inArray(instrumentConstituents.parentInstrumentId, ids), eq(instrumentConstituents.source, "estimate")));
  for (let i = 0; i < rows.length; i += 1000) await db.insert(instrumentConstituents).values(rows.slice(i, i + 1000)).onConflictDoNothing();
  return { estimated: funds.length };
}

/** Replaces one index node's constituents. Keeps the previous set when the new list is empty. */
export async function writeIndexNode(db: DbOrTx, nodeId: string, asOf: string, weights: { instrumentId: string; weightPct: number }[]) {
  if (!weights.length) return 0;
  await db.delete(instrumentConstituents).where(eq(instrumentConstituents.parentInstrumentId, nodeId));
  await db.insert(instrumentConstituents).values(weights.map((row) => ({
    parentInstrumentId: nodeId, childInstrumentId: row.instrumentId, weightPct: row.weightPct, asOf, source: "estimate" as const,
  })));
  return weights.length;
}

/** Public, non synthetic instruments by ISIN. */
export async function instrumentsByIsin(db: DbOrTx, isins: string[]) {
  if (!isins.length) return new Map<string, { id: string; sector: string | null }>();
  const rows = await db.select({ id: instruments.id, isin: instruments.isin, sector: instruments.sector }).from(instruments)
    .where(and(inArray(instruments.isin, isins), isNull(instruments.ownerOrgId), eq(instruments.synthetic, false), ne(instruments.type, "mf")));
  return new Map(rows.map((row) => [row.isin!, { id: row.id, sector: row.sector }]));
}
