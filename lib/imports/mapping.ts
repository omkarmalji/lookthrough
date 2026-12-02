import { and, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { instruments } from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db/client";
import type { ImportRow, InstrumentPick, ReviewRow } from "./csv";

export const visibleInstrument = (orgId: string) => or(isNull(instruments.ownerOrgId), eq(instruments.ownerOrgId, orgId));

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
