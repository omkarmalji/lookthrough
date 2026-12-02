import { and, eq, isNull, or } from "drizzle-orm";
import { getDb, withUser } from "@/lib/db/client";
import { eventEntities, eventFactors, events, factors, instruments } from "@/lib/db/schema";
import { eventDedupe, textFromHtml } from "@/lib/ingestion/normalize";

export async function eventOptions(userId: string, orgId: string | null) {
  return withUser(userId, async (tx) => {
    const [availableFactors, universe] = await Promise.all([
      tx.select().from(factors).orderBy(factors.name),
      tx.select({ name: instruments.name, id: instruments.id, symbol: instruments.nseSymbol }).from(instruments)
        .where(orgId ? or(isNull(instruments.ownerOrgId), eq(instruments.ownerOrgId, orgId)) : isNull(instruments.ownerOrgId)).orderBy(instruments.name).limit(500),
    ]);
    return { factors: availableFactors, universe };
  });
}

export async function saveManualEvent(orgId: string | null, values: {
  title: string; summary: string; sourceUrl?: string;
  severity: number; factorId?: string; direction: "up" | "down" | "uncertain";
  instrumentId?: string;
}) {
  return getDb().transaction(async (tx) => {
    const publishedAt = new Date();
    const title = textFromHtml(values.title);
    const summary = textFromHtml(values.summary);
    if (!title || !summary) throw new Error("Provide a title and a short description.");
    if (values.instrumentId) {
      const instrument = await tx.query.instruments.findFirst({ where: and(eq(instruments.id, values.instrumentId),
        orgId ? or(isNull(instruments.ownerOrgId), eq(instruments.ownerOrgId, orgId)) : isNull(instruments.ownerOrgId)) });
      if (!instrument) throw new Error("Choose an available instrument.");
    }
    const [row] = await tx.insert(events).values({
      type: "manual", title, summary, sourceUrl: values.sourceUrl, sourceName: "Manual scenario", publishedAt,
      severity: values.severity, severityReason: "Scenario severity set by the author", createdByOrgId: orgId,
      dedupeHash: eventDedupe(title, "Manual scenario", publishedAt, orgId ?? "shared"), status: "classified",
    }).onConflictDoNothing().returning({ id: events.id });
    if (!row) throw new Error("A scenario with this title already exists for today.");
    if (values.factorId) await tx.insert(eventFactors).values({ eventId: row.id, factorId: values.factorId, direction: values.direction, magnitude: values.severity });
    if (values.instrumentId) await tx.insert(eventEntities).values({ eventId: row.id, instrumentId: values.instrumentId });
    return row.id;
  });
}
