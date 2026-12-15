import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { DbOrTx } from "@/lib/db/client";
import { clients, factors, holdings, instrumentConstituents, instrumentFactorExposures, instruments, portfolios, prices, unlistedQuotes } from "@/lib/db/schema";
import { tagsByInstrument } from "@/lib/engine/exposure";
import { latestConstituents, lookThrough, MAX_DEPTH } from "@/lib/engine/lookthrough";
import { istDateString } from "@/lib/format/dates";
import { flags } from "@/lib/env";
import { samplePortfolioName } from "@/lib/auth/demo";

export async function loadPortfolioData(db: DbOrTx, orgId: string, demoPricing: boolean) {
  const visible = or(isNull(instruments.ownerOrgId), eq(instruments.ownerOrgId, orgId));
  const [people, positions, allFactors] = await Promise.all([
    db.select().from(clients).where(eq(clients.orgId, orgId)).orderBy(asc(clients.name)),
    db.select({ holding: holdings, portfolio: portfolios, instrument: instruments })
      .from(holdings)
      .innerJoin(portfolios, and(eq(portfolios.id, holdings.portfolioId), eq(portfolios.orgId, holdings.orgId)))
      .innerJoin(instruments, eq(instruments.id, holdings.instrumentId))
      .where(and(eq(holdings.orgId, orgId), visible)),
    db.select().from(factors),
  ]);
  const positionIds = [...new Set(positions.map(({ instrument }) => instrument.id))];
  // The master holds every listed security and fund, so load only held instruments and what they look through to.
  const universe = positions.map(({ instrument }) => instrument);
  const links: (typeof instrumentConstituents.$inferSelect)[] = [];
  const seen = new Set(positionIds);
  let frontier = positionIds;
  for (let depth = 0; depth < MAX_DEPTH && frontier.length; depth++) {
    const found = await db.select({ link: instrumentConstituents, child: instruments }).from(instrumentConstituents)
      .innerJoin(instruments, eq(instruments.id, instrumentConstituents.childInstrumentId))
      .where(and(inArray(instrumentConstituents.parentInstrumentId, frontier), visible));
    links.push(...found.map(({ link }) => link));
    frontier = [];
    for (const { child } of found) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      universe.push(child);
      frontier.push(child.id);
    }
  }
  const ids = [...seen];
  const allowed = demoPricing ? ["demo"] : flags.unlicensedPrices() ? ["amfi", "yahoo"] : ["amfi"];
  const today = istDateString();
  const [tags, latest, quotes] = await Promise.all([
    ids.length ? db.select().from(instrumentFactorExposures).where(inArray(instrumentFactorExposures.instrumentId, ids)) : [],
    positionIds.length ? db.selectDistinctOn([prices.instrumentId], { instrumentId: prices.instrumentId, date: prices.date, close: prices.close })
      .from(prices).innerJoin(instruments, eq(instruments.id, prices.instrumentId)).where(and(
      inArray(prices.instrumentId, positionIds), inArray(prices.source, allowed), sql`${prices.date} <= ${today}`,
      demoPricing ? undefined : or(isNull(instruments.quoteSymbol), eq(prices.source, "yahoo")),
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
    estimated: link.source === "estimate",
  })));
  const valued = positions.map((position) => {
    const { holding, instrument, portfolio } = position;
    const hasPrivateQuote = instrument.ownerOrgId !== null && instrument.quoteSymbol !== null;
    const usePricedClose = (instrument.type !== "unlisted_equity" || hasPrivateQuote)
      && (!demoPricing || portfolio.name === samplePortfolioName);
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
  /** Held funds whose look-through is an estimate, with the basis shown to the user. */
  const estimatedFunds = (rows: typeof valued) => {
    const out = new Map<string, { parentId: string; name: string; basis: string; valueInr: number }>();
    for (const { instrument, valueInr } of rows) {
      const parts = constituents.get(instrument.id);
      if (!parts?.length || !parts.every((part) => part.estimated) || instrument.synthetic) continue;
      const basis = parts.map((part) => {
        const name = (instrumentMap.get(part.childId)?.name ?? "").replace(/ index \(estimated weights\)$/, "");
        return parts.length > 1 ? `${name} ${Math.round(part.weightPct)}%` : name;
      }).join(", ");
      const entry = out.get(instrument.id) ?? { parentId: instrument.id, name: instrument.name, basis, valueInr: 0 };
      entry.valueInr += valueInr;
      out.set(instrument.id, entry);
    }
    return [...out.values()].sort((a, b) => b.valueInr - a.valueInr);
  };
  return { people, valued, quotes, instrumentMap, factorMap, tags: indexedTags, expand, estimatedFunds };
}
