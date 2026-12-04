import { and, eq, inArray, isNull, or } from "drizzle-orm";
import { getDb, withUser } from "@/lib/db/client";
import { eventEntities, eventFactors, events, factors, instruments } from "@/lib/db/schema";
import { eventDedupe, textFromHtml } from "@/lib/ingestion/normalize";

export async function eventOptions(userId: string, orgId: string | null) {
  return withUser(userId, async (tx) => {
    const [availableFactors, universe] = await Promise.all([
      tx.select().from(factors).orderBy(factors.name),
      tx.select({ name: instruments.name, id: instruments.id, symbol: instruments.nseSymbol }).from(instruments)
        .where(and(eq(instruments.synthetic, false), orgId ? or(isNull(instruments.ownerOrgId), eq(instruments.ownerOrgId, orgId)) : isNull(instruments.ownerOrgId))).orderBy(instruments.name).limit(500),
    ]);
    return { factors: availableFactors, universe };
  });
}

export async function saveManualEvent(orgId: string | null, values: {
  title: string; summary: string; sourceUrl?: string;
  severity: number; factorIds: string[]; direction: "up" | "down" | "uncertain";
  instrumentIds: string[];
}) {
  return getDb().transaction(async (tx) => {
    const publishedAt = new Date();
    const title = textFromHtml(values.title);
    const summary = textFromHtml(values.summary);
    if (!title || !summary) throw new Error("Provide a title and a short description.");
    if (values.instrumentIds.length) {
      const available = await tx.select({ id: instruments.id }).from(instruments).where(and(inArray(instruments.id, values.instrumentIds),
        orgId ? or(isNull(instruments.ownerOrgId), eq(instruments.ownerOrgId, orgId)) : isNull(instruments.ownerOrgId)));
      if (available.length !== values.instrumentIds.length) throw new Error("Choose available instruments.");
    }
    const [row] = await tx.insert(events).values({
      type: "manual", title, summary, sourceUrl: values.sourceUrl, sourceName: "Manual scenario", publishedAt,
      severity: values.severity, severityReason: "Scenario severity set by the author", createdByOrgId: orgId,
      dedupeHash: eventDedupe(title, "Manual scenario", publishedAt, orgId ?? "shared"), status: "classified",
    }).onConflictDoNothing().returning({ id: events.id });
    if (!row) throw new Error("A scenario with this title already exists for today.");
    if (values.factorIds.length) await tx.insert(eventFactors).values(values.factorIds.map((factorId) => ({ eventId: row.id, factorId, direction: values.direction, magnitude: values.severity })));
    if (values.instrumentIds.length) await tx.insert(eventEntities).values(values.instrumentIds.map((instrumentId) => ({ eventId: row.id, instrumentId })));
    return row.id;
  });
}
