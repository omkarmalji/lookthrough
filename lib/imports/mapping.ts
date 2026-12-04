import { and, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { instruments } from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db/client";
import { masterKinds, type ImportRow, type InstrumentPick, type ReviewRow } from "./csv";

// Index and asset class nodes exist only inside look-through and are never offered for a holding.
export const visibleInstrument = (orgId: string) => and(eq(instruments.synthetic, false), or(isNull(instruments.ownerOrgId), eq(instruments.ownerOrgId, orgId)));

const fields = { id: instruments.id, name: instruments.name, isin: instruments.isin, nseSymbol: instruments.nseSymbol };

export async function searchInstrument(db: DbOrTx, orgId: string, search: string) {
  const term = search.trim().slice(0, 160);
  if (!term) return [];
  const pattern = `%${term.replace(/[\\%_]/g, "\\$&")}%`;
  return db.select(fields).from(instruments).where(and(visibleInstrument(orgId), or(
    eq(instruments.isin, term.toUpperCase()),
    ilike(instruments.nseSymbol, pattern), ilike(instruments.amfiCode, pattern), ilike(instruments.name, pattern),
    sql`${instruments.name} operator(extensions.%) ${term}`,
  ))).orderBy(sql`case when ${instruments.isin} = ${term.toUpperCase()} then 0
    when ${instruments.nseSymbol} = ${term.toUpperCase()} or ${instruments.amfiCode} = ${term} then 1 else 2 end`,
    desc(sql`extensions.similarity(${instruments.name}, ${term})`)).limit(8);
}

export async function mapInstrument(db: DbOrTx, orgId: string, name: string): Promise<InstrumentPick | null> {
  const upper = name.toUpperCase();
  const [match] = await db.select(fields).from(instruments).where(and(visibleInstrument(orgId), or(
    eq(instruments.isin, upper), eq(instruments.nseSymbol, upper), eq(instruments.amfiCode, name),
    sql`lower(${instruments.name}) = lower(${name})`,
  ))).orderBy(sql`case when ${instruments.isin} = ${upper} then 0
    when ${instruments.nseSymbol} = ${upper} or ${instruments.amfiCode} = ${name} then 1 else 2 end`, instruments.id).limit(1);
  return match ?? null;
}

const SUGGEST_SIMILARITY = 0.5;

/** One best name match of the same kind per row, for review. Never applied without the user seeing it. */
async function suggestInstruments(db: DbOrTx, orgId: string, items: { ord: number; name: string; kind: string }[]) {
  if (!items.length) return new Map<number, InstrumentPick>();
  type Found = { ord: number; id: string; name: string; isin: string | null; nse_symbol: string | null };
  const result: unknown = await db.execute<Found>(sql`
    select q.ord, i.id, i.name, i.isin, i.nse_symbol
    from jsonb_to_recordset(${JSON.stringify(items)}::jsonb) as q(ord int, name text, kind text)
    cross join lateral (
      select c.id, c.name, c.isin, c.nse_symbol from ${instruments} c
      where (c.owner_org_id is null or c.owner_org_id = ${orgId}) and not c.synthetic and c.type::text = q.kind
        and c.name operator(extensions.%) q.name and extensions.similarity(c.name, q.name) >= ${SUGGEST_SIMILARITY}
      order by extensions.similarity(c.name, q.name) desc, c.id limit 1
    ) i`);
  // postgres-js returns the rows; other drivers (PGlite in tests) wrap them in { rows }.
  const found = (Array.isArray(result) ? result : (result as { rows: Found[] }).rows) as Found[];
  return new Map(found.map((row) => [Number(row.ord), { id: row.id, name: row.name, isin: row.isin, nseSymbol: row.nse_symbol }]));
}

/**
 * Template rows carry statement names. Exact symbol, ISIN or name matches first; then a
 * flagged name suggestion for listed kinds; other kinds become private instruments on confirm.
 */
export async function mapTemplateRows(db: DbOrTx, orgId: string, rows: ImportRow[]): Promise<ReviewRow[]> {
  const first = await mapRows(db, orgId, rows);
  const retry = first.filter((row) => !row.instrument && row.label && row.label !== row.symbol);
  const byLabel = new Map((await mapRows(db, orgId, retry.map((row) => ({ ...row, symbol: row.label! }))))
    .map((row) => [row.line, row.instrument]));
  const exact = first.map((row) => ({ ...row, instrument: row.instrument ?? byLabel.get(row.line) ?? null }));
  // Foreign currency holdings (a US broker account) are never in the Indian master, so they skip suggestions.
  const listedHere = (row: ImportRow) => !!row.kind && masterKinds.includes(row.kind) && !row.currency;
  const listed = exact.filter((row) => !row.instrument && listedHere(row));
  const suggestions = await suggestInstruments(db, orgId, listed.map((row) => ({ ord: row.line, name: row.label ?? row.symbol, kind: row.kind! })));
  return exact.map((row) => {
    if (row.instrument || !row.kind) return row;
    const suggestion = suggestions.get(row.line);
    if (suggestion) return { ...row, instrument: suggestion, suggested: true };
    return listedHere(row) ? row : { ...row, private: true };
  });
}

export async function mapRows(db: DbOrTx, orgId: string, rows: ImportRow[]): Promise<ReviewRow[]> {
  if (!rows.length) return [];
  const keys = [...new Set(rows.map((row) => row.symbol.toUpperCase()))];
  const name = sql<string>`upper(${instruments.name})`;
  const matches = await db.select({ ...fields, amfiCode: instruments.amfiCode }).from(instruments).where(and(
    visibleInstrument(orgId), or(inArray(instruments.isin, keys), inArray(instruments.nseSymbol, keys), inArray(instruments.amfiCode, keys), inArray(name, keys)),
  )).orderBy(instruments.id);
  const byIsin = new Map(matches.filter((item) => item.isin).map((item) => [item.isin, item]));
  const bySymbol = new Map(matches.filter((item) => item.nseSymbol).map((item) => [item.nseSymbol, item]));
  const byCode = new Map(matches.filter((item) => item.amfiCode).map((item) => [item.amfiCode, item]));
  const byName = new Map(matches.map((item) => [item.name.toUpperCase(), item]));
  return rows.map((row) => {
    const key = row.symbol.toUpperCase();
    return { ...row, instrument: byIsin.get(key) ?? bySymbol.get(key) ?? byCode.get(key) ?? byName.get(key) ?? null };
  });
}
