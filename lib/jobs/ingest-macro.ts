import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { eventFactors, events, factors, macroObservations, macroSeries } from "@/lib/db/schema";
import { addDaysIso, istDateString } from "@/lib/format/dates";
import { ruleSeverity } from "@/lib/engine/severity";
import { eventDedupe, fetchSource } from "@/lib/ingestion/normalize";

const observations = z.object({
  observations: z.array(z.object({ date: z.iso.date(), value: z.string() })),
});
const moveRule = z.object({ window_days: z.number().int().positive(), pct: z.number().positive() });

export async function ingestMacro() {
  const key = process.env.FRED_API_KEY;
  if (!key) return { skipped: 1, observations: 0, added: 0 };
  const db = getDb();
  const series = await db.select().from(macroSeries).where(eq(macroSeries.source, "fred"));
  const counts = { skipped: 0, observations: 0, added: 0, failures: [] as string[] };
  for (const item of series) {
    const rule = moveRule.safeParse(item.moveRule);
    if (!rule.success) { counts.skipped++; continue; }
    const url = new URL("https://api.stlouisfed.org/fred/series/observations");
    url.search = new URLSearchParams({
      api_key: key, series_id: item.code, file_type: "json", sort_order: "asc",
      observation_start: addDaysIso(istDateString(), -Math.max(rule.data.window_days * 3, 28)),
    }).toString();
    let values;
    try {
      const response = await fetchSource(url, "FRED");
      values = observations.parse(await response.json()).observations.flatMap(({ date, value }) =>
        value.trim() && Number.isFinite(Number(value)) ? [{ date, value: Number(value) }] : [],
      );
    } catch {
      counts.failures.push(item.code);
      continue;
    }
    if (!values.length) continue;
    await db.insert(macroObservations).values(values.map((row) => ({ ...row, seriesId: item.id }))).onConflictDoNothing();
    counts.observations += values.length;
    const latest = values.at(-1)!;
    const cutoff = addDaysIso(latest.date, -rule.data.window_days);
    const base = values.findLast((row) => row.date <= cutoff);
    if (!base || base.value === 0) continue;
    const move = (latest.value - base.value) / Math.abs(base.value) * 100;
    if (Math.abs(move) < rule.data.pct || latest.date < addDaysIso(istDateString(), -12)) continue;
    const title = `${item.name} ${move < 0 ? "down" : "up"} ${Math.abs(move).toFixed(1)}% in ${rule.data.window_days} days`;
    const publishedAt = new Date(`${latest.date}T00:00:00Z`);
    const severity = ruleSeverity({ type: "macro", title, sourceName: "FRED", macroMovePct: move, macroRulePct: rule.data.pct });
    counts.added += await db.transaction(async (tx) => {
      const [event] = await tx.insert(events).values({
        title, type: "macro", sourceName: "FRED", sourceUrl: `https://fred.stlouisfed.org/series/${item.code}`,
        publishedAt, severity: severity.severity, severityReason: severity.reason,
        dedupeHash: eventDedupe(title, "FRED", publishedAt), status: "classified",
        summary: `${item.name} moved from ${base.value} to ${latest.value} ${item.unit} between ${base.date} and ${latest.date}.`,
      }).onConflictDoNothing().returning({ id: events.id });
      if (!event) return 0;
      const factor = item.factorSlug ? await tx.query.factors.findFirst({ where: eq(factors.slug, item.factorSlug) }) : null;
      if (factor) await tx.insert(eventFactors).values({
        eventId: event.id, factorId: factor.id, direction: move < 0 ? "down" : "up", magnitude: severity.severity,
      });
      return 1;
    });
  }
  return counts;
}
