import { and, eq, isNull, ne, or, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/lib/db/client";
import { clients, holdings, instruments, memberships, orgs, portfolios, profiles, unlistedQuotes } from "@/lib/db/schema";

type OrgInput = Pick<typeof orgs.$inferInsert, "name" | "type" | "sebiRegNo">;

async function copyDemo(tx: Tx, organization: typeof orgs.$inferSelect) {
  const demo = await tx.query.orgs.findFirst({
    where: and(eq(orgs.isDemo, true), eq(orgs.type, organization.type === "individual" ? "individual" : "pms"), ne(orgs.id, organization.id)),
  });
  if (!demo) return false;
  const demoClients = await tx.query.clients.findMany({ where: eq(clients.orgId, demo.id) });
  const copiedInstruments = new Map<string, string>();
  for (const { id, name, residency, countryCode } of demoClients) {
    const [client] = await tx.insert(clients).values({ orgId: organization.id, name, residency, countryCode }).returning();
    const sourcePortfolios = await tx.query.portfolios.findMany({ where: eq(portfolios.clientId, id) });
    for (const { id: sourceId, name, asOf, source } of sourcePortfolios) {
      const [portfolio] = await tx.insert(portfolios).values({
        orgId: organization.id, clientId: client.id, name, asOf, source,
      }).returning();
      const rows = await tx.select({
        holding: holdings, ownerOrgId: instruments.ownerOrgId, instrumentName: instruments.name, sector: instruments.sector,
      }).from(holdings).innerJoin(instruments, eq(instruments.id, holdings.instrumentId))
        .where(and(eq(holdings.portfolioId, sourceId), eq(holdings.orgId, demo.id), or(
          isNull(instruments.ownerOrgId), and(eq(instruments.ownerOrgId, demo.id), eq(instruments.type, "unlisted_equity")),
        )));
      const positions: (typeof holdings.$inferInsert)[] = [];
      for (const { holding, ownerOrgId, instrumentName, sector } of rows) {
        const sourceInstrumentId = holding.instrumentId;
        let instrumentId = copiedInstruments.get(sourceInstrumentId);
        if (ownerOrgId && !instrumentId) {
          const [instrument] = await tx.insert(instruments).values({
            name: instrumentName, sector, type: "unlisted_equity", ownerOrgId: organization.id,
          }).returning({ id: instruments.id });
          instrumentId = instrument.id;
          copiedInstruments.set(sourceInstrumentId, instrumentId);
          const indications = await tx.select().from(unlistedQuotes).where(eq(unlistedQuotes.instrumentId, sourceInstrumentId));
          if (indications.length) await tx.insert(unlistedQuotes).values(indications.map(({ sourceName, sourceUrl, price, observedOn }) => ({
            instrumentId: instrument.id, sourceName, sourceUrl, price, observedOn,
          })));
        }
        positions.push({
          orgId: organization.id, portfolioId: portfolio.id, instrumentId: instrumentId ?? sourceInstrumentId,
          quantity: holding.quantity, avgCost: holding.avgCost, valueInr: holding.valueInr, asOf: holding.asOf, acquiredOn: holding.acquiredOn,
        });
      }
      if (positions.length) await tx.insert(holdings).values(positions);
    }
  }
  return demoClients.length > 0;
}

export async function createWorkspace(userId: string, fullName: string, values: OrgInput, useDemo: boolean) {
  return getDb().transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
    const existing = await tx.query.memberships.findFirst({ where: eq(memberships.userId, userId) });
    if (existing) return { created: false, copied: false };
    const [organization] = await tx.insert(orgs).values(values).returning();
    await tx.insert(memberships).values({ userId, orgId: organization.id, role: "owner" });
    await tx.insert(profiles).values({ userId, fullName }).onConflictDoNothing();
    const copied = useDemo && await copyDemo(tx, organization);
    if (!copied && organization.type === "individual") {
      await tx.insert(clients).values({ orgId: organization.id, name: "Me" });
    }
    return { created: true, copied, orgId: organization.id };
  });
}
