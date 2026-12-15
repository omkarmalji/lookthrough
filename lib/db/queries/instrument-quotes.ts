import { and, eq, exists, or, sql } from "drizzle-orm";
import { getDb, withUser, type DbOrTx, type Tx } from "@/lib/db/client";
import { holdings, instruments, memberships, orgs, prices } from "@/lib/db/schema";
import type { QuoteSettings } from "@/lib/prices/quote-settings";

function heldPrivateInstrument(db: DbOrTx, orgId: string, id: string) {
  return and(eq(instruments.id, id), eq(instruments.ownerOrgId, orgId), exists(
    db.select({ id: holdings.id }).from(holdings)
      .where(and(eq(holdings.instrumentId, instruments.id), eq(holdings.orgId, orgId))),
  ));
}

export function getHeldPrivateInstrument(userId: string, orgId: string, id: string) {
  return withUser(userId, async (tx) => {
    const [instrument] = await tx.select().from(instruments).where(heldPrivateInstrument(tx, orgId, id));
    return instrument;
  });
}

export async function replaceInstrumentQuote(tx: Tx, id: string, settings: QuoteSettings) {
  const [changed] = await tx.update(instruments).set(settings).where(and(eq(instruments.id, id), or(
    sql`${instruments.quoteSymbol} is distinct from ${settings.quoteSymbol}`,
    sql`${instruments.quoteCurrency} is distinct from ${settings.quoteCurrency}`,
  ))).returning({ id: instruments.id });
  if (changed) {
    await tx.delete(prices).where(and(eq(prices.instrumentId, id), eq(prices.source, "yahoo")));
  }
}

export function saveHeldInstrumentQuote(userId: string, orgId: string, id: string, settings: QuoteSettings) {
  return getDb().transaction(async (tx) => {
    const [instrument] = await tx.select({ id: instruments.id }).from(instruments)
      .innerJoin(orgs, eq(orgs.id, instruments.ownerOrgId))
      .innerJoin(memberships, and(eq(memberships.orgId, orgs.id), eq(memberships.userId, userId)))
      .where(and(heldPrivateInstrument(tx, orgId, id), eq(orgs.isDemo, false), eq(memberships.role, "owner")))
      .for("update", { of: instruments });
    if (!instrument) return false;
    await replaceInstrumentQuote(tx, instrument.id, settings);
    return true;
  });
}

export function assignInstrumentQuotes(entries: {
  org_email: string; instrument_name: string; quoteSymbol: string; quoteCurrency: NonNullable<QuoteSettings["quoteCurrency"]>;
}[]) {
  return getDb().transaction(async (tx) => {
    const assignments = [];
    for (const entry of entries) {
      const matches = await tx.selectDistinct({ id: instruments.id }).from(instruments)
        .innerJoin(orgs, eq(orgs.id, instruments.ownerOrgId))
        .innerJoin(memberships, eq(memberships.orgId, orgs.id))
        .where(and(eq(orgs.isDemo, false), eq(memberships.role, "owner"), eq(instruments.name, entry.instrument_name),
          sql`exists (select 1 from auth.users u where u.id = ${memberships.userId} and u.email = ${entry.org_email})`,
        )).limit(2);
      if (matches.length !== 1) throw new Error("Expected one private instrument match.");
      assignments.push({ id: matches[0].id, quoteSymbol: entry.quoteSymbol, quoteCurrency: entry.quoteCurrency });
    }
    assignments.sort((a, b) => a.id.localeCompare(b.id));
    for (const { id, ...settings } of assignments) {
      await replaceInstrumentQuote(tx, id, settings);
    }
    return assignments.length;
  });
}
