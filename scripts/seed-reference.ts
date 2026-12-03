import { readFileSync } from "node:fs";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import Papa from "papaparse";
import { z } from "zod";
import type { Tx } from "@/lib/db/client";
import { factorCategory, factors, instrumentConstituents, instrumentFactorExposures, instruments, unlistedQuotes, prices, macroSeries, taxRules } from "@/lib/db/schema";
import { addDaysIso } from "@/lib/format/dates";
import { demoId, demoNumber } from "./seed-ids";
import factorData from "./data/factors.json";
import tagData from "./data/factor-tags.json";

const schemeData = [
  { key: "flexi", name: "Parag Parikh Flexi Cap Fund", type: "mf", amfiCode: "122639", allocation: 78, holdings: "HDFCBANK ICICIBANK ITC BAJAJHLDNG POWERGRID COALINDIA AXISBANK KOTAKBANK HCLTECH INFY TCS ONGC CIPLA SUNPHARMA SBIN LT M&M NESTLEIND HINDUNILVR EICHERMOT" },
  { key: "index", name: "Axis Nifty 100 Index Fund", type: "mf", amfiCode: "147666", allocation: 71, holdings: "HDFCBANK RELIANCE ICICIBANK BHARTIARTL INFY SBIN TCS LT AXISBANK KOTAKBANK ITC M&M SUNPHARMA BAJFINANCE HINDUNILVR NTPC MARUTI TITAN HCLTECH ONGC" },
  { key: "mid", name: "HDFC Mid Cap Fund", type: "mf", amfiCode: "118989", allocation: 69, holdings: "APOLLOHOSP CUMMINSIND MAXHEALTH COALINDIA ABB POLYCAB MUTHOOTFIN PFC CGPOWER VBL CHOLAFIN TORNTPHARM ZYDUSLIFE SIEMENS BOSCHLTD ENRIN TVSMOTOR SOLARINDS MAZDOCK TATAPOWER" },
  { key: "banking", name: "SBI Banking & Financial Services Fund", type: "mf", amfiCode: "133859", allocation: 86, holdings: "HDFCBANK ICICIBANK SBIN AXISBANK KOTAKBANK BAJFINANCE BAJAJFINSV BANKBARODA PNB CANBK UNIONBANK HDFCLIFE SBILIFE CHOLAFIN HDFCAMC BSE PFC SHRIRAMFIN MUTHOOTFIN JIOFIN" },
  { key: "tech", name: "ICICI Prudential Technology Fund", type: "mf", amfiCode: "120594", allocation: 82, holdings: "TCS INFY HCLTECH TECHM WIPRO LTM BHARTIARTL IDEA ETERNAL BSE RELIANCE SIEMENS ABB CGPOWER POLYCAB BEL POWERINDIA CUMMINSIND ADANIENSOL TATAPOWER" },
  { key: "balanced", name: "HDFC Balanced Advantage Fund", type: "mf", amfiCode: "118968", allocation: 63, holdings: "ICICIBANK HDFCBANK SBIN RELIANCE LT NTPC INFY BHARTIARTL ITC ONGC POWERGRID HCLTECH AXISBANK TCS SUNPHARMA TITAN COALINDIA ASIANPAINT CIPLA BRITANNIA" },
  { key: "northstar", name: "Northstar Quality PMS", type: "pms_strategy", allocation: 89, holdings: "HDFCBANK INDIGO RELIANCE ASIANPAINT TCS INFY BEL SUNPHARMA ICICIBANK DRREDDY" },
  { key: "banyan", name: "Banyan Emerging Leaders PMS", type: "pms_strategy", allocation: 91, holdings: "HAL MAZDOCK POLYCAB SHRIRAMFIN ZYDUSLIFE BEL LT ONGC JSWSTEEL EICHERMOT" },
  { key: "kestrel", name: "Kestrel Growth AIF Cat II", type: "aif", allocation: 76, holdings: "VBL TATACAP ETERNAL INDIGO HCLTECH CIPLA ADANIPORTS DLF" },
] as const;

const stocksSchema = z.array(z.object({
  "Company Name": z.string().min(1), Industry: z.string().min(1), Symbol: z.string().min(1),
  "ISIN Code": z.string().length(12),
})).length(100);

export async function seedReference(tx: Tx, today: string) {
  const stocks = stocksSchema.parse(Papa.parse(readFileSync("scripts/data/nifty100.csv", "utf8"), {
    header: true, skipEmptyLines: "greedy",
  }).data);
  const seedStocks = stocks.map((row) => ({
    id: demoId(`stock:${row.Symbol}`), type: "equity_listed" as const,
    name: row["Company Name"].replace(/ Ltd\.$/, ""), isin: row["ISIN Code"], nseSymbol: row.Symbol,
    sector: row.Industry, industry: row.Industry,
  }));
  await tx.insert(instruments).values(seedStocks).onConflictDoNothing({ target: instruments.isin });
  const liveStocks = await tx.select().from(instruments).where(and(
    isNull(instruments.ownerOrgId), inArray(instruments.isin, seedStocks.map((row) => row.isin)),
  ));
  const found = new Map(liveStocks.map((row) => [row.isin, row]));
  const idOf = new Map(seedStocks.flatMap((row) => {
    const live = found.get(row.isin);
    return live ? [[row.nseSymbol, live.id] as const] : [];
  }));
  const assetRows = [
    ...schemeData.map((scheme) => ({ key: scheme.key, name: scheme.name, type: scheme.type, amfiCode: "amfiCode" in scheme ? scheme.amfiCode : null })),
    { key: "unlisted-a", name: "Cedar Mobility Private Limited", type: "unlisted_equity" as const, amfiCode: null },
    { key: "unlisted-b", name: "Western Grid Services Private Limited", type: "unlisted_equity" as const, amfiCode: null },
  ];
  await tx.insert(instruments).values(assetRows.map(({ key, ...fields }) => ({
    ...fields, id: demoId(`asset:${key}`), sector: fields.type === "unlisted_equity" ? "Industrials" : null,
  }))).onConflictDoUpdate({ target: instruments.id, set: { amfiCode: sql`excluded.amfi_code`, name: sql`excluded.name` } });
  for (const asset of assetRows) idOf.set(asset.key, demoId(`asset:${asset.key}`));
  const findAsset = (key: string) => {
    const id = idOf.get(key);
    if (!id) throw new Error(`Sample asset ${key} is missing.`);
    return id;
  };

  const constituents = schemeData.flatMap((scheme) => {
    const symbols = scheme.holdings.split(" ");
    const weights = symbols.map((_, i) => Math.pow(.87, i));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    return symbols.map((symbol, i) => ({
      parentInstrumentId: findAsset(scheme.key), childInstrumentId: findAsset(symbol),
      weightPct: Math.round((scheme.allocation * weights[i] / total) * 100) / 100,
      asOf: today, source: "manual" as const,
    }));
  });
  await tx.insert(instrumentConstituents).values(constituents).onConflictDoNothing();
  const factorRows = z.array(z.object({
    slug: z.string(), name: z.string(), description: z.string(), category: z.enum(factorCategory.enumValues),
  })).parse(factorData);
  await tx.insert(factors).values(factorRows.map((row) => ({ ...row, id: demoId(`factor:${row.slug}`) }))).onConflictDoNothing();
  const factorMap = new Map((await tx.select().from(factors)).map((row) => [row.slug, row.id]));
  // Hand-written tags are reviewed by us, so they seed as approved. Model suggestions stay "suggested".
  const tagRows = tagData.flatMap(({ symbol, slug, direction, rationale }) => {
    const instrumentId = idOf.get(symbol);
    const factorId = factorMap.get(slug);
    return instrumentId && factorId ? [{
      instrumentId, factorId, direction: z.enum(["positive", "negative", "mixed"]).parse(direction), rationale, status: "approved" as const,
    }] : [];
  });
  await tx.insert(instrumentFactorExposures).values(tagRows).onConflictDoNothing();
  const instrumentIds = sql.join(tagRows.map((row) => sql`${row.instrumentId}::uuid`), sql`, `);
  const factorIds = sql.join(tagRows.map((row) => sql`${row.factorId}::uuid`), sql`, `);
  await tx.execute(sql`update ${instrumentFactorExposures} set status = 'approved'
    where status = 'suggested' and (instrument_id, factor_id) in (select * from unnest(array[${instrumentIds}], array[${factorIds}]))`);
  for (const [key, base] of [["unlisted-a", 450], ["unlisted-b", 860]] as const) {
    for (const [index, price] of [base * .92, base, base * 1.13].entries()) {
      await tx.insert(unlistedQuotes).values({
        id: demoId(`quote:${key}:${index}`), instrumentId: findAsset(key),
        sourceName: `Sample indication ${index + 1}`, price: Math.round(price), observedOn: addDaysIso(today, -(index + 1) * 3),
      }).onConflictDoUpdate({ target: unlistedQuotes.id, set: { observedOn: sql`excluded.observed_on` } });
    }
  }

  await tx.insert(macroSeries).values([
    { code: "DCOILBRENTEU", name: "Brent crude", unit: "USD per barrel", factorSlug: "crude_oil", moveRule: { window_days: 5, pct: 5 } },
    { code: "DEXINUS", name: "USD / INR", unit: "INR per USD", factorSlug: "usd_inr", moveRule: { window_days: 5, pct: 1 } },
    { code: "DGS10", name: "US 10-year yield", unit: "%", factorSlug: "us_rates", moveRule: { window_days: 5, pct: 5 } },
    { code: "DFF", name: "Fed funds rate", unit: "%", factorSlug: "us_rates", moveRule: { window_days: 5, pct: 3 } },
    { code: "DTWEXBGS", name: "Broad dollar index", unit: "Index", factorSlug: "usd_inr", moveRule: { window_days: 5, pct: 2 } },
  ].map((row) => ({ ...row, source: "fred" as const }))).onConflictDoNothing();
  await tx.insert(taxRules).values([
    { key: "equity_listed", value: { months: 12 }, effectiveFrom: "2024-07-23", note: "Income Tax Department, sale of shares." },
    { key: "unlisted_equity", value: { months: 24, longTermRatePct: 12.5 }, effectiveFrom: "2024-07-23", note: "Base rate before applicable surcharge and cess. Short-term tax depends on the taxpayer." },
  ]).onConflictDoNothing();

  const sectorById = new Map(seedStocks.map((stock) => [idOf.get(stock.nseSymbol), stock.sector]));
  const lastPrices = await seedPrices(tx, today, idOf, sectorById);
  return { idOf, factorMap, lastPrices };
}

async function seedPrices(tx: Tx, today: string, idOf: Map<string, string>, sectorById: Map<string | undefined, string>) {
  const rows: (typeof prices.$inferInsert)[] = [];
  const last = new Map<string, number>();
  const dates = Array.from({ length: 180 }, (_, i) => addDaysIso(today, i - 179)).filter((day) => {
    const weekday = new Date(day).getUTCDay();
    return weekday !== 0 && weekday !== 6;
  });
  for (const [key, instrumentId] of idOf) {
    if (key.startsWith("unlisted")) continue;
    const sector = sectorById.get(instrumentId) ?? "Funds";
    let close = 100 + demoNumber(key) * 2000;
    for (const date of dates) {
      const sectorMove = demoNumber(`${sector}:${date}`) - .48;
      const idMove = demoNumber(`${key}:${date}`) - .5;
      close = Math.round(close * (1 + sectorMove * .031 + idMove * .024) * 100) / 100;
      rows.push({ instrumentId, date, close, source: "demo" });
    }
    last.set(key, close);
  }
  for (let index = 0; index < rows.length; index += 750) {
    await tx.insert(prices).values(rows.slice(index, index + 750)).onConflictDoUpdate({
      target: [prices.instrumentId, prices.date, prices.source], set: { close: sql`excluded.close` },
      setWhere: eq(prices.source, "demo"),
    });
  }
  return last;
}
