import { and, eq, inArray, isNull, like, or, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { dealerQuotes, events, holdings, impactCards, instruments, orgs, portfolios, prices, unlistedQuotes } from "@/lib/db/schema";
import { addDaysIso, daysBetweenIso, istDateString } from "@/lib/format/dates";

const shiftIso = (value: string, days: number) => {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : new Date(date.valueOf() + days * 86_400_000).toISOString();
};

/**
 * Keeps the sample workspaces current: moves sample events, synthetic prices,
 * sample unlisted quotes and demo holding dates forward by the days since the
 * seed, so "today" in the demo is always today. Card text is kept; only the
 * dates stored inside cards move. Live events and real workspaces are untouched.
 */
export async function refreshDemoDates() {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('lookthrough-demo-seed'))`);
    const [anchor] = await tx.select({ publishedAt: events.publishedAt }).from(events).where(eq(events.dedupeHash, "demo:brent"));
    if (!anchor) return { shiftedDays: 0, skipped: 1 };
    const days = daysBetweenIso(istDateString(anchor.publishedAt), istDateString());
    if (days <= 0) return { shiftedDays: 0 };
    const interval = sql`${days}::int * interval '1 day'`;
    await tx.update(events).set({ publishedAt: sql`${events.publishedAt} + ${interval}` }).where(like(events.dedupeHash, "demo:%"));
    // "Today" sample events must not land later than now, or they stay hidden until that time.
    const morning = new Date(`${istDateString()}T00:05:00+05:30`);
    await tx.update(events).set({ publishedAt: morning }).where(and(like(events.dedupeHash, "demo:%"), sql`${events.publishedAt} > now()`));
    // Two steps so the unique (instrument, date, source) key never collides mid-update.
    await tx.update(prices).set({ date: sql`${prices.date} + ${days + 100000}::int` }).where(eq(prices.source, "demo"));
    await tx.update(prices).set({ date: sql`${prices.date} - 100000` }).where(eq(prices.source, "demo"));
    const demoOrgs = (await tx.select({ id: orgs.id }).from(orgs).where(eq(orgs.isDemo, true))).map((row) => row.id);
    const demoQuoteInstruments = tx.select({ id: instruments.id }).from(instruments)
      .where(or(isNull(instruments.ownerOrgId), inArray(instruments.ownerOrgId, demoOrgs)));
    await tx.update(unlistedQuotes).set({ observedOn: sql`${unlistedQuotes.observedOn} + ${days}::int` })
      .where(and(like(unlistedQuotes.sourceName, "Sample indication%"), inArray(unlistedQuotes.instrumentId, demoQuoteInstruments)));
    if (demoOrgs.length) {
      const sampleInstruments = tx.select({ id: instruments.id }).from(instruments)
        .where(and(inArray(instruments.ownerOrgId, demoOrgs), eq(instruments.type, "unlisted_equity")));
      // The seed has one observation per sample dealer and instrument.
      await tx.update(dealerQuotes).set({ observedAt: sql`${dealerQuotes.observedAt} + ${interval}` })
        .where(and(inArray(dealerQuotes.instrumentId, sampleInstruments), like(dealerQuotes.site, "Sample dealer %"), eq(dealerQuotes.url, "")));
      await tx.update(portfolios).set({ asOf: sql`${portfolios.asOf} + ${days}::int` }).where(inArray(portfolios.orgId, demoOrgs));
      await tx.update(holdings).set({
        asOf: sql`${holdings.asOf} + ${days}::int`,
        acquiredOn: sql`${holdings.acquiredOn} + ${days}::int`,
      }).where(inArray(holdings.orgId, demoOrgs));
      const cards = await tx.select({ id: impactCards.id, body: impactCards.body }).from(impactCards)
        .innerJoin(events, eq(events.id, impactCards.eventId))
        .where(and(inArray(impactCards.orgId, demoOrgs), like(events.dedupeHash, "demo:%")));
      for (const card of cards) {
        const body = card.body as { sources?: { published_at: string }[]; analogues?: { date: string }[] };
        const sources = body.sources?.map((source) => ({ ...source, published_at: shiftIso(source.published_at, days) }));
        const analogues = body.analogues?.map((item) => ({ ...item, date: /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? addDaysIso(item.date, days) : shiftIso(item.date, days) }));
        await tx.update(impactCards).set({ body: { ...body, sources, analogues } }).where(eq(impactCards.id, card.id));
      }
      return { shiftedDays: days, cards: cards.length };
    }
    return { shiftedDays: days };
  });
}
