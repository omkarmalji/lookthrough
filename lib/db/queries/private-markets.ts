import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { getDb, withUser } from "@/lib/db/client";
import { dealerQuotes, holdings, instruments, memberships, privateCompanyProfiles } from "@/lib/db/schema";
import { isDealerQuoteSpike, type DealerQuoteSource } from "@/lib/private-markets/quotes";

const trackedCompany = and(
  eq(privateCompanyProfiles.trackPublic, true),
  isNotNull(instruments.ownerOrgId),
  eq(instruments.type, "unlisted_equity"),
);

export function trackedDealerSources() {
  return getDb().select({
    instrumentId: privateCompanyProfiles.instrumentId,
    sources: privateCompanyProfiles.quoteSources,
  }).from(privateCompanyProfiles)
    .innerJoin(instruments, eq(instruments.id, privateCompanyProfiles.instrumentId))
    .where(trackedCompany);
}

export async function storeDealerQuote(instrumentId: string, source: DealerQuoteSource, price: number, observedAt: Date) {
  return getDb().transaction(async (tx) => {
    const [profile] = await tx.select({ sources: privateCompanyProfiles.quoteSources })
      .from(privateCompanyProfiles)
      .innerJoin(instruments, eq(instruments.id, privateCompanyProfiles.instrumentId))
      .where(and(trackedCompany, eq(privateCompanyProfiles.instrumentId, instrumentId)))
      .for("update", { of: privateCompanyProfiles });
    if (!Array.isArray(profile?.sources) || !profile.sources.some((item) => item?.site === source.site && item?.url === source.url)) {
      return null;
    }

    const [previous] = await tx.select({
      price: dealerQuotes.price, flagged: dealerQuotes.flagged, observedAt: dealerQuotes.observedAt,
    }).from(dealerQuotes)
      .where(and(eq(dealerQuotes.instrumentId, instrumentId), eq(dealerQuotes.site, source.site)))
      .orderBy(desc(dealerQuotes.observedOn), desc(dealerQuotes.observedAt))
      .limit(1);
    if (previous && previous.observedAt >= observedAt) return null;

    const flagged = isDealerQuoteSpike(price, previous?.price ?? null)
      || (previous?.flagged === true && previous.price === price);
    const values = { url: source.url, price, observedAt, flagged };
    await tx.insert(dealerQuotes).values({ instrumentId, site: source.site, ...values })
      .onConflictDoUpdate({
        target: [dealerQuotes.instrumentId, dealerQuotes.site, dealerQuotes.observedOn],
        set: values,
      });
    return { flagged };
  });
}

type ProfileValues = Omit<typeof privateCompanyProfiles.$inferInsert, "instrumentId" | "updatedAt">;

export function saveHeldCompanyProfile(userId: string, orgId: string, instrumentId: string, profile: ProfileValues) {
  return withUser(userId, async (tx) => {
    const [held] = await tx.select({ id: instruments.id }).from(instruments)
      .innerJoin(holdings, and(eq(holdings.instrumentId, instruments.id), eq(holdings.orgId, orgId)))
      .where(and(eq(instruments.id, instrumentId), eq(instruments.ownerOrgId, orgId), eq(instruments.type, "unlisted_equity")))
      .limit(1);
    if (!held) return false;
    const values = { ...profile, updatedAt: new Date() };
    await tx.insert(privateCompanyProfiles).values({ instrumentId, ...values })
      .onConflictDoUpdate({ target: privateCompanyProfiles.instrumentId, set: values });
    return true;
  });
}

interface BootstrapEntry {
  match: { org_email: string; instrument_name: string };
  profile: ProfileValues;
}

export async function bootstrapPrivateCompanyProfiles(entries: BootstrapEntry[]): Promise<number> {
  return getDb().transaction(async (tx) => {
    for (const [index, { match, profile }] of entries.entries()) {
      const matches = await tx.selectDistinct({ id: instruments.id }).from(instruments)
        .innerJoin(memberships, eq(memberships.orgId, instruments.ownerOrgId))
        .where(and(
          eq(instruments.name, match.instrument_name),
          eq(memberships.role, "owner"),
          sql`exists (select 1 from auth.users u where u.id = ${memberships.userId} and u.email = ${match.org_email})`,
        )).limit(2);
      if (matches.length !== 1) throw new BootstrapMatchError(index + 1);

      const values = { ...profile, updatedAt: new Date() };
      await tx.insert(privateCompanyProfiles).values({ instrumentId: matches[0].id, ...values })
        .onConflictDoUpdate({ target: privateCompanyProfiles.instrumentId, set: values });
    }
    return entries.length;
  });
}

export class BootstrapMatchError extends Error {
  constructor(public readonly row: number) {
    super("Expected one private instrument match.");
  }
}
