import { and, eq, inArray, isNull } from "drizzle-orm";
import type { DbOrTx } from "@/lib/db/client";
import { factors, instrumentFactorExposures, instruments, macroSeries } from "@/lib/db/schema";
import { BUCKETS } from "@/lib/engine/estimate";

/**
 * Global reference data: world indices, US rates, oil and the factors that let
 * war, Fed and oil news reach holdings. Shared by the seed and the one-off
 * `scripts/add-global-reference.ts`, and safe to apply more than once.
 */

export type MarketGroup = "rates" | "indices" | "commodities";

export const GLOBAL_SERIES: {
  code: string; name: string; short: string; unit: string; group: MarketGroup;
  factorSlug: string | null; moveRule: { window_days: number; pct: number };
}[] = [
  { code: "DFEDTARU", name: "Fed funds target (upper)", short: "Fed target", unit: "%", group: "rates", factorSlug: "us_rates", moveRule: { window_days: 7, pct: 1 } },
  { code: "DFEDTARL", name: "Fed funds target (lower)", short: "Fed target low", unit: "%", group: "rates", factorSlug: null, moveRule: { window_days: 7, pct: 1 } },
  { code: "SOFR", name: "SOFR, US overnight repo rate", short: "SOFR (US repo)", unit: "%", group: "rates", factorSlug: null, moveRule: { window_days: 5, pct: 10 } },
  { code: "DFF", name: "Fed funds effective rate", short: "Fed funds", unit: "%", group: "rates", factorSlug: null, moveRule: { window_days: 5, pct: 3 } },
  { code: "DGS2", name: "US 2-year yield", short: "US 2Y", unit: "%", group: "rates", factorSlug: "us_rates", moveRule: { window_days: 5, pct: 6 } },
  { code: "DGS10", name: "US 10-year yield", short: "US 10Y", unit: "%", group: "rates", factorSlug: "us_rates", moveRule: { window_days: 5, pct: 5 } },
  { code: "SP500", name: "S&P 500", short: "S&P 500", unit: "Index", group: "indices", factorSlug: "global_equity_markets", moveRule: { window_days: 1, pct: 2.5 } },
  { code: "NASDAQCOM", name: "Nasdaq Composite", short: "Nasdaq", unit: "Index", group: "indices", factorSlug: null, moveRule: { window_days: 1, pct: 3 } },
  { code: "DJIA", name: "Dow Jones Industrial Average", short: "Dow Jones", unit: "Index", group: "indices", factorSlug: null, moveRule: { window_days: 1, pct: 2.5 } },
  { code: "NIKKEI225", name: "Nikkei 225", short: "Nikkei 225", unit: "Index", group: "indices", factorSlug: "global_equity_markets", moveRule: { window_days: 1, pct: 3 } },
  { code: "VIXCLS", name: "CBOE volatility index (VIX)", short: "VIX", unit: "Index", group: "indices", factorSlug: null, moveRule: { window_days: 1, pct: 25 } },
  { code: "DCOILBRENTEU", name: "Brent crude", short: "Brent", unit: "USD per barrel", group: "commodities", factorSlug: "crude_oil", moveRule: { window_days: 5, pct: 5 } },
  { code: "DCOILWTICO", name: "WTI crude", short: "WTI", unit: "USD per barrel", group: "commodities", factorSlug: null, moveRule: { window_days: 5, pct: 5 } },
  { code: "DEXINUS", name: "USD / INR", short: "USD / INR", unit: "INR per USD", group: "commodities", factorSlug: "usd_inr", moveRule: { window_days: 5, pct: 1 } },
  { code: "DEXUSEU", name: "EUR / USD", short: "EUR / USD", unit: "USD per EUR", group: "commodities", factorSlug: null, moveRule: { window_days: 5, pct: 1 } },
  { code: "DTWEXBGS", name: "Broad dollar index", short: "Dollar index", unit: "Index", group: "commodities", factorSlug: "usd_inr", moveRule: { window_days: 5, pct: 2 } },
];

export const GLOBAL_FACTORS = [
  { slug: "armed_conflict", name: "War and armed conflict", category: "geopolitical" as const,
    description: "Wars, military strikes, ceasefires and escalation anywhere that can move oil, defence orders, shipping and risk appetite." },
  { slug: "global_equity_markets", name: "World stock markets", category: "macro" as const,
    description: "Large moves in the S&P 500, Nikkei and other major indices, which flow into international funds and foreign investor appetite." },
  { slug: "us_economy", name: "US economy", category: "macro" as const,
    description: "US jobs, inflation, growth and recession signals that drive US technology budgets and global risk appetite." },
];

/** The global factors the Global page groups news by, in display order. */
export const GLOBAL_WATCH = [
  { key: "war", label: "War and geopolitics", slugs: ["armed_conflict", "middle_east_conflict", "russia_sanctions", "china_supply_chain"] },
  { key: "us", label: "US economy and the Fed", slugs: ["us_rates", "us_economy", "us_tariffs"] },
  { key: "oil", label: "Oil and energy", slugs: ["crude_oil", "natural_gas"] },
  { key: "markets", label: "World markets", slugs: ["global_equity_markets", "usd_inr"] },
] as const;

export const GLOBAL_WATCH_SLUGS = new Set<string>(GLOBAL_WATCH.flatMap((group) => group.slugs));

type Tag = { slug: string; direction: "positive" | "negative" | "mixed"; rationale: string } & ({ symbol: string } | { bucket: keyof typeof BUCKETS });

/** Stated sensitivities, not forecasts. Buckets are the look-through nodes for gold, international and debt funds. */
export const GLOBAL_TAGS: Tag[] = [
  ...["HAL", "BEL", "BDL", "DATAPATTNS", "MAZDOCK", "COCHINSHIP"].map((symbol) => ({ symbol, slug: "armed_conflict", direction: "positive" as const,
    rationale: "Conflict tends to raise defence procurement and order flow." })),
  ...["BPCL", "IOC", "HINDPETRO"].map((symbol) => ({ symbol, slug: "armed_conflict", direction: "negative" as const,
    rationale: "Conflict near supply routes raises crude feedstock costs for fuel marketers." })),
  { symbol: "INDIGO", slug: "armed_conflict", direction: "negative", rationale: "Airspace closures and jet fuel prices change airline costs." },
  { symbol: "ASIANPAINT", slug: "armed_conflict", direction: "negative", rationale: "Crude linked raw materials make up a large part of input costs." },
  { bucket: "gold", slug: "armed_conflict", direction: "positive", rationale: "Gold is commonly bought as a haven during conflict." },
  { bucket: "gold", slug: "us_rates", direction: "negative", rationale: "Higher US rates raise the cost of holding a non yielding asset." },
  { bucket: "international", slug: "us_rates", direction: "mixed", rationale: "US rates change valuations of US listed companies and the dollar." },
  { bucket: "debt", slug: "us_rates", direction: "mixed", rationale: "US yields influence foreign flows into Indian bonds." },
  { bucket: "international", slug: "global_equity_markets", direction: "positive", rationale: "International funds hold the companies in these indices." },
  { bucket: "international", slug: "us_economy", direction: "positive", rationale: "US listed companies earn mostly from the US economy." },
  ...["TCS", "INFY", "HCLTECH", "WIPRO", "TECHM", "LTM"].map((symbol) => ({ symbol, slug: "us_economy", direction: "positive" as const,
    rationale: "A large share of revenue comes from US clients' technology budgets." })),
];

/** Inserts global factors, series and tags. Never changes or removes existing rows. */
export async function applyGlobalReference(tx: DbOrTx, factorId: (slug: string) => string | undefined = () => undefined) {
  await tx.insert(factors).values(GLOBAL_FACTORS.map((row) => {
    const id = factorId(row.slug);
    return id ? { ...row, id } : row;
  })).onConflictDoNothing();
  await tx.insert(macroSeries).values(GLOBAL_SERIES.map(({ code, name, unit, factorSlug, moveRule }) =>
    ({ code, name, unit, factorSlug, moveRule, source: "fred" as const }))).onConflictDoNothing();
  const factorRows = await tx.select({ id: factors.id, slug: factors.slug }).from(factors);
  const factorIds = new Map(factorRows.map((row) => [row.slug, row.id]));
  const symbols = GLOBAL_TAGS.flatMap((tag) => "symbol" in tag ? [tag.symbol] : []);
  const bucketNames = GLOBAL_TAGS.flatMap((tag) => "bucket" in tag ? [BUCKETS[tag.bucket].name] : []);
  const [listed, buckets] = await Promise.all([
    tx.select({ id: instruments.id, symbol: instruments.nseSymbol }).from(instruments)
      .where(and(inArray(instruments.nseSymbol, symbols), isNull(instruments.ownerOrgId), eq(instruments.type, "equity_listed"))),
    tx.select({ id: instruments.id, name: instruments.name }).from(instruments)
      .where(and(inArray(instruments.name, bucketNames), isNull(instruments.ownerOrgId), eq(instruments.synthetic, true))),
  ]);
  const bySymbol = new Map(listed.map((row) => [row.symbol, row.id]));
  const byBucket = new Map(buckets.map((row) => [row.name, row.id]));
  const rows = GLOBAL_TAGS.flatMap((tag) => {
    const instrumentId = "symbol" in tag ? bySymbol.get(tag.symbol) : byBucket.get(BUCKETS[tag.bucket].name);
    const id = factorIds.get(tag.slug);
    return instrumentId && id ? [{ instrumentId, factorId: id, direction: tag.direction, rationale: tag.rationale, status: "approved" as const }] : [];
  });
  if (rows.length) await tx.insert(instrumentFactorExposures).values(rows).onConflictDoNothing();
  const missing = GLOBAL_TAGS.filter((tag) => "symbol" in tag ? !bySymbol.has(tag.symbol) : !byBucket.has(BUCKETS[tag.bucket].name))
    .map((tag) => "symbol" in tag ? tag.symbol : tag.bucket);
  return { tags: rows.length, missing: [...new Set(missing)], series: GLOBAL_SERIES.length, factors: GLOBAL_FACTORS.length };
}
