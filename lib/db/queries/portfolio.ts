import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { DbOrTx } from "@/lib/db/client";
import { clients, factors, holdings, instrumentConstituents, instrumentFactorExposures, instruments, portfolios, prices, unlistedQuotes } from "@/lib/db/schema";
import { tagsByInstrument } from "@/lib/engine/exposure";
import { latestConstituents, lookThrough } from "@/lib/engine/lookthrough";
import { istDateString } from "@/lib/format/dates";
import { flags } from "@/lib/env";
import { samplePortfolioName } from "@/lib/auth/demo";

export async function loadPortfolioData(db: DbOrTx, orgId: string, demoPricing: boolean) {
  const [people, positions, universe, allFactors] = await Promise.all([
    db.select().from(clients).where(eq(clients.orgId, orgId)).orderBy(asc(clients.name)),
    db.select({ holding: holdings, portfolio: portfolios, instrument: instruments })
      .from(holdings)
      .innerJoin(portfolios, and(eq(portfolios.id, holdings.portfolioId), eq(portfolios.orgId, holdings.orgId)))
      .innerJoin(instruments, eq(instruments.id, holdings.instrumentId))
      .where(and(eq(holdings.orgId, orgId), or(isNull(instruments.ownerOrgId), eq(instruments.ownerOrgId, orgId)))),
    db.select().from(instruments).where(or(isNull(instruments.ownerOrgId), eq(instruments.ownerOrgId, orgId))),
    db.select().from(factors),
  ]);
  const ids = universe.map((instrument) => instrument.id);
  const positionIds = [...new Set(positions.map(({ instrument }) => instrument.id))];
  const allowed = demoPricing ? ["demo"] : flags.unlicensedPrices() ? ["amfi", "yahoo"] : ["amfi"];
  const today = istDateString();
  const [links, tags, latest, quotes] = await Promise.all([
    ids.length ? db.select().from(instrumentConstituents).where(and(
      inArray(instrumentConstituents.parentInstrumentId, ids), inArray(instrumentConstituents.childInstrumentId, ids),
    )) : [],
    ids.length ? db.select().from(instrumentFactorExposures).where(inArray(instrumentFactorExposures.instrumentId, ids)) : [],
    positionIds.length ? db.selectDistinctOn([prices.instrumentId]).from(prices).where(and(
      inArray(prices.instrumentId, positionIds), inArray(prices.source, allowed), sql`${prices.date} <= ${today}`,
    )).orderBy(prices.instrumentId, sql`${prices.date} desc`, prices.source) : [],
    positionIds.length ? db.select().from(unlistedQuotes).where(and(
      inArray(unlistedQuotes.instrumentId, positionIds), sql`${unlistedQuotes.observedOn} between ${today}::date - 30 and ${today}::date`,
    )).orderBy(asc(unlistedQuotes.price)) : [],
  ]);
  const byId = new Map(latest.map((price) => [price.instrumentId, price]));
  const instrumentMap = new Map(universe.map((instrument) => [instrument.id, instrument]));
  const factorMap = new Map(allFactors.map((factor) => [factor.id, factor]));
  const indexedTags = tagsByInstrument(tags);
  const constituents = latestConstituents(links.filter((link) => link.asOf <= today).map((link) => ({
    parentId: link.parentInstrumentId, childId: link.childInstrumentId, asOf: link.asOf, weightPct: link.weightPct,
  })));
  const valued = positions.map((position) => {
    const { holding, instrument, portfolio } = position;
    const usePricedClose = instrument.type !== "unlisted_equity" && (!demoPricing || portfolio.name === samplePortfolioName);
    const price = usePricedClose ? byId.get(instrument.id) : undefined;
    const useClose = price && holding.quantity !== null && price.date >= holding.asOf;
    return {
      ...position,
      valueInr: useClose ? holding.quantity! * price.close : holding.valueInr ?? 0,
      asOf: useClose ? price.date : holding.asOf,
    };
  });
  const expand = (rows: typeof valued) => lookThrough(
    rows.map(({ holding, valueInr }) => ({ holdingId: holding.id, instrumentId: holding.instrumentId, valueInr })),
    constituents, instrumentMap,
  );
  return { people, valued, quotes, instrumentMap, factorMap, tags: indexedTags, expand };
}
