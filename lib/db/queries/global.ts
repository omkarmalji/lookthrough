import { and, desc, eq, gte, inArray, isNull, lt, ne, or } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { eventFactors, events, factors, impacts, macroObservations, macroSeries } from "@/lib/db/schema";
import { marketTile, uniqueByTitle, type MarketTile } from "@/lib/engine/markets";
import { addDaysIso, istDateString, startOfIstDay } from "@/lib/format/dates";
import { GLOBAL_SERIES, GLOBAL_WATCH } from "@/lib/reference/global";

type Scope = { user: { id: string }; org: { id: string } };

/** Latest value, changes and a 90 day sparkline for each tracked world series, in display order. */
export async function getGlobalMarkets({ user }: Scope, options: { codes?: string[] } = {}): Promise<MarketTile[]> {
  const wanted = options.codes ?? GLOBAL_SERIES.map((row) => row.code);
  return withUser(user.id, async (tx) => {
    const series = await tx.select().from(macroSeries).where(inArray(macroSeries.code, wanted));
    if (!series.length) return [];
    const since = addDaysIso(istDateString(), -400);
    const rows = await tx.select().from(macroObservations)
      .where(and(inArray(macroObservations.seriesId, series.map((row) => row.id)), gte(macroObservations.date, since)));
    const bySeries = Map.groupBy(rows, (row) => row.seriesId);
    return wanted.flatMap((code) => {
      const item = series.find((row) => row.code === code);
      const meta = GLOBAL_SERIES.find((row) => row.code === code);
      if (!item) return [];
      const tile = marketTile(
        { code, name: meta?.name ?? item.name, short: meta?.short ?? item.name, unit: item.unit, group: meta?.group ?? "indices" },
        (bySeries.get(item.id) ?? []).map((row) => ({ date: row.date, value: Number(row.value) })),
      );
      return tile ? [tile] : [];
    });
  });
}

export type GlobalStory = { id: string; title: string; sourceName: string; publishedAt: Date; severity: number; type: string; touches: boolean };

/** Recent war, US, oil and world market stories, grouped by desk and with repeated headlines removed. */
export async function getGlobalStories({ user, org }: Scope, days = 10) {
  return withUser(user.id, async (tx) => {
    const now = new Date();
    const slugs = GLOBAL_WATCH.flatMap((group) => [...group.slugs]);
    const rows = await tx.select({ event: events, slug: factors.slug }).from(events)
      .innerJoin(eventFactors, eq(eventFactors.eventId, events.id))
      .innerJoin(factors, eq(factors.id, eventFactors.factorId))
      .where(and(
        or(isNull(events.createdByOrgId), eq(events.createdByOrgId, org.id)),
        ne(events.status, "ignored"), lt(events.publishedAt, now),
        gte(events.publishedAt, startOfIstDay(addDaysIso(istDateString(now), -days))),
        inArray(factors.slug, slugs),
      ))
      .orderBy(desc(events.severity), desc(events.publishedAt)).limit(600);
    const names = new Map((await tx.select({ slug: factors.slug, name: factors.name }).from(factors).where(inArray(factors.slug, slugs))).map((row) => [row.slug, row.name]));
    const ids = [...new Set(rows.map((row) => row.event.id))];
    const touched = ids.length ? new Set((await tx.select({ id: impacts.eventId }).from(impacts)
      .where(and(eq(impacts.orgId, org.id), inArray(impacts.eventId, ids))))
      .map((row) => row.id)) : new Set<string>();
    return GLOBAL_WATCH.map((group) => {
      const members = rows.filter((row) => (group.slugs as readonly string[]).includes(row.slug))
        .map(({ event }): GlobalStory => ({
          id: event.id, title: event.title, sourceName: event.sourceName, publishedAt: event.publishedAt,
          severity: event.severity, type: event.type, touches: touched.has(event.id),
        }));
      // Newest first within the desk, after removing duplicates that came in under several factors.
      const unique = uniqueByTitle([...new Map(members.map((story) => [story.id, story])).values()])
        .sort((a, b) => b.publishedAt.valueOf() - a.publishedAt.valueOf());
      return { key: group.key, label: group.label, slugs: [...group.slugs], stories: unique, factorNames: group.slugs.flatMap((slug) => {
        const name = names.get(slug);
        return name ? [{ slug, name }] : [];
      }) };
    });
  });
}
