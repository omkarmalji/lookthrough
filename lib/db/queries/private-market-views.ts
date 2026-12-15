import { and, desc, eq, gte, inArray, isNull, lte, ne, or } from "drizzle-orm";
import { withUser, type Tx } from "@/lib/db/client";
import {
  clients, dealerQuotes, eventEntities, events, factors, holdings, instrumentFactorExposures,
  instruments, portfolios, prices, privateCompanyProfiles, unlistedQuotes,
} from "@/lib/db/schema";
import { flags } from "@/lib/env";
import { addDaysIso, istDateString } from "@/lib/format/dates";
import { peerBasketReturn, type PeerCloses } from "@/lib/engine/private-mark";
import { dailyQuoteMedians, holdingMarks, valueAtMark } from "@/lib/private-markets/holding-marks";
import { PEER_FACTOR_RATIONALE, peerSymbols } from "@/lib/private-markets/peer-factors";
import { eventInWorkspace } from "./events";

type Scope = { user: { id: string }; org: { id: string; isDemo: boolean } };

function workspaceHoldings(tx: Tx, orgId: string, id?: string) {
  return tx.select({
    instrument: instruments, profile: privateCompanyProfiles, clientId: portfolios.clientId,
    valueInr: holdings.valueInr, quantity: holdings.quantity,
  }).from(holdings)
    .innerJoin(portfolios, and(eq(portfolios.id, holdings.portfolioId), eq(portfolios.orgId, holdings.orgId)))
    .innerJoin(instruments, eq(instruments.id, holdings.instrumentId))
    .leftJoin(privateCompanyProfiles, eq(privateCompanyProfiles.instrumentId, instruments.id))
    .where(and(eq(holdings.orgId, orgId), eq(instruments.type, "unlisted_equity"),
      or(isNull(instruments.ownerOrgId), eq(instruments.ownerOrgId, orgId)), id ? eq(instruments.id, id) : undefined));
}

function observedQuotes(tx: Tx, ids: string[], now: Date) {
  return tx.select({
    instrumentId: dealerQuotes.instrumentId, source: dealerQuotes.site, url: dealerQuotes.url, price: dealerQuotes.price,
    observedOn: dealerQuotes.observedOn, observedAt: dealerQuotes.observedAt, flagged: dealerQuotes.flagged,
  }).from(dealerQuotes)
    .where(and(inArray(dealerQuotes.instrumentId, ids), lte(dealerQuotes.observedAt, now)))
    .orderBy(desc(dealerQuotes.observedAt), dealerQuotes.site);
}

async function listedPeerCloses(tx: Tx, symbols: string[], today: string, isDemo: boolean) {
  if (!symbols.length || (!isDemo && !flags.unlicensedPrices())) return {};
  const rows = await tx.select({ symbol: instruments.nseSymbol, date: prices.date, close: prices.close })
    .from(prices).innerJoin(instruments, eq(instruments.id, prices.instrumentId))
    .where(and(inArray(instruments.nseSymbol, symbols), eq(instruments.type, "equity_listed"),
      isNull(instruments.ownerOrgId), eq(instruments.synthetic, false), eq(prices.source, isDemo ? "demo" : "yahoo"),
      gte(prices.date, addDaysIso(today, -60)), lte(prices.date, today))).orderBy(prices.date);
  return Object.fromEntries(Map.groupBy(rows, ({ symbol }) => symbol));
}

function companyPeers(symbols: string[], closes: PeerCloses): PeerCloses {
  return Object.fromEntries(symbols.map((symbol) => [symbol, closes[symbol] ?? []]));
}

const visibleEvents = (orgId: string, now: Date) => and(
  eventInWorkspace(orgId), ne(events.status, "ignored"), lte(events.publishedAt, now),
);

const statementTotal = (rows: { valueInr: number | null }[]) =>
  // Portfolio uses the stored statement value for every unlisted position.
  rows.reduce((sum, { valueInr }) => sum + (valueInr ?? 0), 0);

export function getPrivateMarkets({ user, org }: Scope) {
  return withUser(user.id, async (tx) => {
    const now = new Date();
    const today = istDateString(now);
    const positions = await workspaceHoldings(tx, org.id);
    const groups = Map.groupBy(positions, ({ instrument }) => instrument.id);
    const ids = [...groups.keys()];
    if (!ids.length) return { rows: [], now };
    const symbols = peerSymbols(positions.flatMap(({ profile }) => profile?.peers ?? []));
    const [quotes, closes, headlines] = await Promise.all([
      observedQuotes(tx, ids, now),
      listedPeerCloses(tx, symbols, today, org.isDemo),
      tx.selectDistinctOn([eventEntities.instrumentId], {
        instrumentId: eventEntities.instrumentId, id: events.id, title: events.title, publishedAt: events.publishedAt,
      }).from(eventEntities).innerJoin(events, eq(events.id, eventEntities.eventId))
        .where(and(inArray(eventEntities.instrumentId, ids), visibleEvents(org.id, now)))
        .orderBy(eventEntities.instrumentId, desc(events.publishedAt), desc(events.id)),
    ]);
    const quotesById = Map.groupBy(quotes, ({ instrumentId }) => instrumentId);
    const headlineById = new Map(headlines.map((headline) => [headline.instrumentId, headline]));
    const rows = [...groups].map(([id, group]) => {
      const { instrument, profile } = group[0];
      const peers = companyPeers(peerSymbols(profile?.peers ?? []), closes);
      const marks = holdingMarks(quotesById.get(id) ?? [], today, peers);
      return {
        instrument, profile, ...marks, valueInr: statementTotal(group), markValue: valueAtMark(group, marks.current.mark),
        clientCount: new Set(group.map(({ clientId }) => clientId)).size, headline: headlineById.get(id),
      };
    }).sort((a, b) => b.valueInr - a.valueInr || a.instrument.name.localeCompare(b.instrument.name));
    return { rows, now };
  });
}

export function getPrivateHolding({ user, org }: Scope, id: string) {
  return withUser(user.id, async (tx) => {
    const now = new Date();
    const today = istDateString(now);
    const positions = await workspaceHoldings(tx, org.id, id);
    if (!positions.length) return null;
    const { instrument, profile } = positions[0];
    const peers = peerSymbols(profile?.peers ?? []);
    const [quotes, closes, historyQuotes, timeline, people, sensitivities] = await Promise.all([
      observedQuotes(tx, [id], now),
      listedPeerCloses(tx, peers, today, org.isDemo),
      tx.select({ price: unlistedQuotes.price, observedOn: unlistedQuotes.observedOn }).from(unlistedQuotes)
        .where(and(eq(unlistedQuotes.instrumentId, id), lte(unlistedQuotes.observedOn, today))),
      tx.select({ id: events.id, title: events.title, source: events.sourceName, publishedAt: events.publishedAt })
        .from(events).innerJoin(eventEntities, eq(eventEntities.eventId, events.id))
        .where(and(eq(eventEntities.instrumentId, id), visibleEvents(org.id, now)))
        .orderBy(desc(events.publishedAt), desc(events.id)),
      tx.select({ id: clients.id, name: clients.name }).from(clients)
        .where(and(eq(clients.orgId, org.id), inArray(clients.id, [...new Set(positions.map(({ clientId }) => clientId))]))),
      tx.select({ name: factors.name, direction: instrumentFactorExposures.direction, status: instrumentFactorExposures.status })
        .from(instrumentFactorExposures).innerJoin(factors, eq(factors.id, instrumentFactorExposures.factorId))
        .where(and(eq(instrumentFactorExposures.instrumentId, id),
          eq(instrumentFactorExposures.rationale, PEER_FACTOR_RATIONALE), ne(instrumentFactorExposures.status, "rejected")))
        .orderBy(factors.name),
    ]);
    const positionsByClient = Map.groupBy(positions, ({ clientId }) => clientId);
    const holders = people.map((person) => ({ ...person, valueInr: statementTotal(positionsByClient.get(person.id) ?? []) }))
      .sort((a, b) => b.valueInr - a.valueInr || a.name.localeCompare(b.name));
    const basket = companyPeers(peers, closes);
    const marks = holdingMarks(quotes, today, basket);
    return {
      instrument, profile, ...marks, now, peers, quotes, timeline, holders, sensitivities,
      basketMove: peerBasketReturn(basket, addDaysIso(today, -30), today),
      // Statement indications and unflagged dealer quotes together, so the chart agrees with the quote list beside it.
      history: dailyQuoteMedians([
        ...historyQuotes,
        ...quotes.filter(({ flagged }) => !flagged).map(({ price, observedOn }) => ({ price, observedOn })),
      ]),
    };
  });
}

export type PrivateHoldingDetail = NonNullable<Awaited<ReturnType<typeof getPrivateHolding>>>;
