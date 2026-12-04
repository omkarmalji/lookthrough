import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { eventFactors, events, factors, macroObservations, macroSeries } from "@/lib/db/schema";
import { addDaysIso, istDateString } from "@/lib/format/dates";
import { ruleSeverity } from "@/lib/engine/severity";
import { eventDedupe } from "@/lib/ingestion/normalize";
import { alreadyRaised, fetchFredSeries, moveTitle, seriesMove } from "@/lib/ingestion/fred";

const moveRule = z.object({ window_days: z.number().int().positive(), pct: z.number().positive() });

/** Pulls every FRED series (API with a key, public CSV without) and raises an event when a move crosses its rule. */
export async function ingestMacro() {
  const db = getDb();
  const series = await db.select().from(macroSeries).where(eq(macroSeries.source, "fred"));
  const counts = { skipped: 0, observations: 0, added: 0, failures: [] as string[] };
  for (const item of series) {
    const rule = moveRule.safeParse(item.moveRule);
    if (!rule.success) { counts.skipped++; continue; }
    // A year of history feeds the Global markets panel; the rule only looks at the last few days.
    const start = addDaysIso(istDateString(), -400);
    let values;
    try {
      values = await fetchFredSeries(item.code, start);
    } catch {
      counts.failures.push(item.code);
      continue;
    }
    if (!values.length) continue;
    for (let i = 0; i < values.length; i += 500) {
      await db.insert(macroObservations).values(values.slice(i, i + 500).map((row) => ({ ...row, seriesId: item.id })))
        .onConflictDoUpdate({ target: [macroObservations.seriesId, macroObservations.date], set: { value: sql`excluded.value` } });
    }
    counts.observations += values.length;
    const move = seriesMove(values, rule.data.window_days, addDaysIso);
    if (!move || Math.abs(move.pct) < rule.data.pct || move.latest.date < addDaysIso(istDateString(), -12)) continue;
    const sourceUrl = `https://fred.stlouisfed.org/series/${item.code}`;
    const [previous] = await db.select({ at: events.publishedAt }).from(events)
      .where(and(eq(events.sourceName, "FRED"), eq(events.sourceUrl, sourceUrl))).orderBy(desc(events.publishedAt)).limit(1);
    if (alreadyRaised(previous ? istDateString(previous.at) : null, move.latest.date, rule.data.window_days, addDaysIso)) continue;
    const title = moveTitle(item.name, item.unit, move, rule.data.window_days);
    const publishedAt = new Date(`${move.latest.date}T00:00:00Z`);
    const severity = ruleSeverity({ type: "macro", title, sourceName: "FRED", macroMovePct: move.pct, macroRulePct: rule.data.pct });
    counts.added += await db.transaction(async (tx) => {
      const [event] = await tx.insert(events).values({
        title, type: "macro", sourceName: "FRED", sourceUrl,
        publishedAt, severity: severity.severity, severityReason: severity.reason,
        dedupeHash: eventDedupe(title, "FRED", publishedAt), status: "classified",
        summary: `${item.name} moved from ${move.base.value} to ${move.latest.value} ${item.unit} between ${move.base.date} and ${move.latest.date}.`,
      }).onConflictDoNothing().returning({ id: events.id });
      if (!event) return 0;
      const factor = item.factorSlug ? await tx.query.factors.findFirst({ where: eq(factors.slug, item.factorSlug) }) : null;
      if (factor) await tx.insert(eventFactors).values({
        eventId: event.id, factorId: factor.id, direction: move.change < 0 ? "down" : "up", magnitude: severity.severity,
      });
      return 1;
    });
  }
  return counts;
}

