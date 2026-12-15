import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { clients, eventEntities, events, instruments, orgs, privateCompanyProfiles } from "@/lib/db/schema";
import { eventDedupe, type EventInput } from "@/lib/ingestion/normalize";

const optedIn = and(eq(privateCompanyProfiles.trackPublic, true), eq(instruments.type, "unlisted_equity"));

export async function trackedPrivateNews() {
  const db = getDb();
  const profiles = await db.select({
    instrumentId: instruments.id,
    instrumentName: instruments.name,
    legalName: privateCompanyProfiles.legalName,
    ownerOrgId: orgs.id,
    orgName: orgs.name,
  }).from(privateCompanyProfiles)
    .innerJoin(instruments, eq(instruments.id, privateCompanyProfiles.instrumentId))
    .innerJoin(orgs, eq(orgs.id, instruments.ownerOrgId))
    .where(optedIn);
  if (!profiles.length) return [];

  const people = await db.select({ orgId: clients.orgId, id: clients.id, name: clients.name })
    .from(clients).where(inArray(clients.orgId, [...new Set(profiles.map(({ ownerOrgId }) => ownerOrgId))]));
  const clientsByOrg = Map.groupBy(people, ({ orgId }) => orgId);
  return profiles.map((profile) => ({ ...profile, clients: clientsByOrg.get(profile.ownerOrgId) ?? [] }));
}

export async function storePrivateNews(profile: {
  instrumentId: string; ownerOrgId: string; legalName: string | null; instrumentName: string;
}, items: (EventInput & { severity: number; severityReason: string })[]) {
  return getDb().transaction(async (tx) => {
    const [current] = await tx.select({ legalName: privateCompanyProfiles.legalName, instrumentName: instruments.name })
      .from(privateCompanyProfiles)
      .innerJoin(instruments, eq(instruments.id, privateCompanyProfiles.instrumentId))
      .where(and(optedIn, eq(instruments.id, profile.instrumentId), eq(instruments.ownerOrgId, profile.ownerOrgId)))
      .for("update", { of: privateCompanyProfiles });
    if (!current || current.legalName !== profile.legalName || current.instrumentName !== profile.instrumentName) return 0;

    const scope = `private-news:${profile.ownerOrgId}:${profile.instrumentId}`;
    const added = await tx.insert(events).values(items.map((item) => ({
      ...item,
      createdByOrgId: profile.ownerOrgId,
      dedupeHash: eventDedupe(item.title, item.sourceName, item.publishedAt, scope),
      status: "classified" as const,
    }))).onConflictDoNothing({ target: events.dedupeHash }).returning({ id: events.id });
    if (added.length) await tx.insert(eventEntities).values(added.map(({ id }) => ({
      eventId: id, instrumentId: profile.instrumentId, relation: "subject" as const,
    })));
    return added.length;
  });
}
