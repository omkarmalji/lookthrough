import { and, between, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { getDb, type DbOrTx } from "@/lib/db/client";
import { holdings, instrumentConstituents, instruments, macroObservations, macroSeries, orgs, prices } from "@/lib/db/schema";
import { flags } from "@/lib/env";
import { addDaysIso, istDateString } from "@/lib/format/dates";
import { AmfiNavProvider } from "@/lib/prices/amfi";
import { fxWindowStart, type FxRates } from "@/lib/prices/fx";
import { YahooProvider, type YahooMapping } from "@/lib/prices/yahoo";
import type { InstrumentClose } from "@/lib/prices/provider";
import { quoteCurrency } from "@/lib/prices/quote-settings";

async function store(db: DbOrTx, rows: InstrumentClose[]) {
  const unique = [...new Map(rows.map((row) => [`${row.instrumentId}:${row.date}:${row.source}`, row])).values()];
  for (let i = 0; i < unique.length; i += 500) {
    await db.insert(prices).values(unique.slice(i, i + 500)).onConflictDoUpdate({
      target: [prices.instrumentId, prices.date, prices.source], set: { close: sql`excluded.close` },
    });
  }
  return unique.length;
}

export async function refreshAmfi() {
  // The master lists every AMFI scheme; only funds someone holds or looks through need NAVs.
  const mappings = await getDb().select().from(instruments).where(and(inArray(instruments.type, ["mf", "etf"]), or(
    sql`exists (select 1 from ${holdings} h where h.instrument_id = ${instruments.id})`,
    sql`exists (select 1 from ${instrumentConstituents} c where c.parent_instrument_id = ${instruments.id})`,
  )));
  const day = istDateString();
  const rows = await new AmfiNavProvider(mappings).getCloses(mappings.map((item) => item.id), addDaysIso(day, -7), day);
  return { prices: await store(getDb(), rows) };
}

export async function refreshYahoo() {
  if (!flags.unlicensedPrices()) return { skipped: 1, prices: 0 };
  const db = getDb();
  const owned = db.selectDistinct({ instrumentId: holdings.instrumentId }).from(holdings).as("owned");
  const [listed, configured] = await Promise.all([
    db.select({ id: instruments.id, symbol: instruments.nseSymbol }).from(instruments)
      .innerJoin(owned, eq(owned.instrumentId, instruments.id))
      .where(and(isNull(instruments.ownerOrgId), eq(instruments.type, "equity_listed"), isNotNull(instruments.nseSymbol))).limit(40),
    db.select({ id: instruments.id, symbol: instruments.quoteSymbol, currency: instruments.quoteCurrency })
      .from(instruments).innerJoin(orgs, eq(orgs.id, instruments.ownerOrgId))
      .where(and(eq(orgs.isDemo, false), isNotNull(instruments.quoteSymbol))),
  ]);
  const privateMappings: YahooMapping[] = configured.flatMap(({ id, symbol, currency }) => {
    const parsed = quoteCurrency.safeParse(currency);
    return symbol && parsed.success ? [{ id, symbol, currency: parsed.data }] : [];
  });
  const universe: YahooMapping[] = [
    ...privateMappings,
    ...listed.flatMap(({ id, symbol }) => symbol ? [{ id, symbol: `${symbol}.NS`, currency: "INR" as const }] : []),
  ];
  // Today's in-progress candle is excluded.
  const previous = addDaysIso(istDateString(), -1);
  const from = addDaysIso(previous, -25);
  const fx = await loadFxRates(db, privateMappings, from, previous);
  const { rows, failed } = await new YahooProvider(universe, fx).getCloses(from, previous);
  const expected = new Map(privateMappings.map((mapping) => [mapping.id, mapping]));
  const privateIds = [...new Set(rows.map(({ instrumentId }) => instrumentId).filter((id) => expected.has(id)))];
  if (!privateIds.length) return { prices: await store(db, rows), failed };

  const count = await db.transaction(async (tx) => {
    // A settings edit can finish while Yahoo is fetching. Lock and check the mapping before writing.
    const current = await tx.select({ id: instruments.id, symbol: instruments.quoteSymbol, currency: instruments.quoteCurrency })
      .from(instruments).where(inArray(instruments.id, privateIds)).orderBy(instruments.id).for("update");
    const valid = new Set(current.filter(({ id, symbol, currency }) => {
      const mapping = expected.get(id);
      return mapping?.symbol === symbol && mapping.currency === currency;
    }).map(({ id }) => id));
    return store(tx, rows.filter(({ instrumentId }) => !expected.has(instrumentId) || valid.has(instrumentId)));
  });
  return { prices: count, failed };
}

async function loadFxRates(db: DbOrTx, mappings: YahooMapping[], from: string, to: string): Promise<FxRates> {
  const rows = mappings.some(({ currency }) => currency !== "INR") ? await db
    .select({ code: macroSeries.code, date: macroObservations.date, value: macroObservations.value })
    .from(macroObservations).innerJoin(macroSeries, eq(macroSeries.id, macroObservations.seriesId))
    .where(and(eq(macroSeries.source, "fred"), inArray(macroSeries.code, ["DEXINUS", "DEXUSEU"]),
      between(macroObservations.date, fxWindowStart(from), to))) : [];
  return {
    usdInr: rows.filter(({ code }) => code === "DEXINUS"),
    eurUsd: rows.filter(({ code }) => code === "DEXUSEU"),
  };
}
