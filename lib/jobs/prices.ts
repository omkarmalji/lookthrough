import { and, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { holdings, instrumentConstituents, instruments, prices } from "@/lib/db/schema";
import { flags } from "@/lib/env";
import { addDaysIso, istDateString } from "@/lib/format/dates";
import { AmfiNavProvider } from "@/lib/prices/amfi";
import { YahooProvider } from "@/lib/prices/yahoo";
import type { InstrumentClose } from "@/lib/prices/provider";

async function store(rows: InstrumentClose[]) {
  const unique = [...new Map(rows.map((row) => [`${row.instrumentId}:${row.date}:${row.source}`, row])).values()];
  const db = getDb();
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
  return { prices: await store(rows) };
}

export async function refreshYahoo() {
  if (!flags.unlicensedPrices()) return { skipped: 1, prices: 0 };
  const db = getDb();
  const owned = db.selectDistinct({ instrumentId: holdings.instrumentId }).from(holdings).as("owned");
  const mappings = await db.select().from(instruments).innerJoin(owned, eq(owned.instrumentId, instruments.id))
    .where(and(eq(instruments.type, "equity_listed"), isNotNull(instruments.nseSymbol))).limit(40);
  const universe = mappings.map((item) => item.instruments);
  // Today's in-progress candle is excluded.
  const previous = addDaysIso(istDateString(), -1);
  const rows = await new YahooProvider(universe).getCloses(universe.map((item) => item.id), addDaysIso(previous, -25), previous);
  return { prices: await store(rows) };
}
