import { and, eq, ne, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/lib/db/client";
import { clients, holdings, memberships, orgs, portfolios, profiles } from "@/lib/db/schema";

type OrgInput = Pick<typeof orgs.$inferInsert, "name" | "type" | "sebiRegNo">;

async function copyDemo(tx: Tx, organization: typeof orgs.$inferSelect) {
  const demo = await tx.query.orgs.findFirst({
    where: and(eq(orgs.isDemo, true), eq(orgs.type, organization.type === "individual" ? "individual" : "pms"), ne(orgs.id, organization.id)),
  });
  if (!demo) return false;
  const demoClients = await tx.query.clients.findMany({ where: eq(clients.orgId, demo.id) });
  for (const { id, name, residency, countryCode } of demoClients) {
    const [client] = await tx.insert(clients).values({ orgId: organization.id, name, residency, countryCode }).returning();
    const sourcePortfolios = await tx.query.portfolios.findMany({ where: eq(portfolios.clientId, id) });
    for (const { id: sourceId, name, asOf, source } of sourcePortfolios) {
      const [portfolio] = await tx.insert(portfolios).values({
        orgId: organization.id, clientId: client.id, name, asOf, source,
      }).returning();
      await tx.execute(sql`
        insert into ${holdings} (org_id, portfolio_id, instrument_id, quantity, avg_cost, value_inr, as_of, acquired_on)
        select ${organization.id}, ${portfolio.id}, h.instrument_id, h.quantity, h.avg_cost, h.value_inr, h.as_of, h.acquired_on
        from holdings h join instruments i on i.id = h.instrument_id
        where h.portfolio_id = ${sourceId} and i.owner_org_id is null
      `);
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
