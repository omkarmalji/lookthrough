import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { instruments } from "@/lib/db/schema";
import { fetchSource } from "@/lib/ingestion/normalize";
import { mergeMaster, parseAmfiSchemes, parseNseEquities, parseNseEtfs, type MasterRow } from "@/lib/imports/master";

// NSE archives refuse requests without a browser style user agent.
const NSE_HEADERS = { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36", Accept: "text/csv,*/*" };

async function text(url: string, source: string, headers?: HeadersInit) {
  return (await fetchSource(url, source, headers)).text();
}

/**
 * Adds every NSE listed equity, NSE ETF and AMFI scheme to the shared instrument master so
 * imported statements match by ISIN. Existing rows (and their names, tags and constituents)
 * are left as they are; only a missing symbol or AMFI code is filled in.
 */
export async function syncInstruments() {
  const [equities, etfs, schemes] = await Promise.all([
    text("https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv", "NSE equities", NSE_HEADERS).then(parseNseEquities),
    text("https://nsearchives.nseindia.com/content/equities/eq_etfseclist.csv", "NSE ETFs", NSE_HEADERS).then(parseNseEtfs),
    text("https://portal.amfiindia.com/spages/NAVAll.txt", "AMFI").then(parseAmfiSchemes),
  ]);
  // A partial download must not be mistaken for the whole market.
  if (equities.length < 1000 || schemes.length < 5000) throw new Error(`Instrument lists look incomplete (${equities.length} equities, ${schemes.length} schemes).`);
  const rows = mergeMaster(equities, etfs, schemes);
  return { ...await storeMaster(rows), equities: equities.length, etfs: etfs.length, schemes: schemes.length };
}

export async function storeMaster(rows: MasterRow[]) {
  const db = getDb();
  let written = 0;
  for (let i = 0; i < rows.length; i += 1000) {
    const batch = rows.slice(i, i + 1000);
    const result = await db.insert(instruments).values(batch.map((row) => ({
      isin: row.isin, name: row.name, type: row.type, nseSymbol: row.nseSymbol, amfiCode: row.amfiCode,
      industry: row.industry ?? null, benchmark: row.benchmark ?? null, ownerOrgId: null,
    })))
      .onConflictDoUpdate({
        target: instruments.isin,
        set: {
          nseSymbol: sql`coalesce(${instruments.nseSymbol}, excluded.nse_symbol)`,
          amfiCode: sql`coalesce(${instruments.amfiCode}, excluded.amfi_code)`,
          industry: sql`coalesce(${instruments.industry}, excluded.industry)`,
          benchmark: sql`coalesce(${instruments.benchmark}, excluded.benchmark)`,
        },
        setWhere: sql`${instruments.ownerOrgId} is null and (${instruments.nseSymbol} is null or ${instruments.amfiCode} is null
          or ${instruments.industry} is null or ${instruments.benchmark} is null)`,
      }).returning({ id: instruments.id });
    written += result.length;
  }
  return { written };
}
