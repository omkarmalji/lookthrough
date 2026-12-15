import { eq, sql } from "drizzle-orm";
import type { Tx } from "@/lib/db/client";
import { dealerQuotes, eventEntities, events, instruments, privateCompanyProfiles, unlistedQuotes } from "@/lib/db/schema";
import { addDaysIso } from "@/lib/format/dates";
import { demoId } from "./seed-ids";

const companies = [
  {
    key: "unlisted-a", legalName: "Cedar Mobility Private Limited", sector: "Auto Components",
    peers: ["MARUTI", "M&M", "EICHERMOT"], base: 450, indications: [462, 451, 439],
    rating: "A-/Stable", revenueCr: 618.4, patCr: 42.7,
    title: "Cedar Mobility appoints advisers for a planned IPO",
    summary: "The company appointed merchant bankers to prepare a draft prospectus. A filing date was not announced.",
  },
  {
    key: "unlisted-b", legalName: "Western Grid Services Private Limited", sector: "Power Infrastructure",
    peers: ["POWERGRID", "NTPC", "TATAPOWER"], base: 860, indications: [884, 870, 851],
    rating: "A+/Stable", revenueCr: 984.2, patCr: 76.5,
    title: "Sample Ratings reaffirms Western Grid Services at A+/Stable",
    summary: "The sample rating update cites the company's multiyear grid maintenance contracts and working capital requirements.",
  },
] as const;

export async function seedPrivateMarkets(tx: Tx, today: string, orgId: string, firm: boolean) {
  const idOf = new Map<string, string>();
  for (const company of firm ? companies : companies.slice(0, 1)) {
    const { key, legalName, sector, rating, revenueCr, patCr, base, indications, peers, title, summary } = company;
    const instrumentId = demoId(`asset:${orgId}:${key}`);
    idOf.set(key, instrumentId);
    const [instrument] = await tx.insert(instruments).values({ id: instrumentId, name: legalName, type: "unlisted_equity", ownerOrgId: orgId, sector })
      .onConflictDoUpdate({
        target: instruments.id, set: { name: legalName, sector }, setWhere: eq(instruments.ownerOrgId, orgId),
      }).returning({ id: instruments.id });
    if (!instrument) throw new Error("A sample instrument id belongs to another workspace.");
    const profile = {
      legalName, sector, peers: [...peers], ratingAgency: "Sample Ratings", rating,
      ratingDate: addDaysIso(today, -18), revenueCr, patCr, financialsPeriod: "FY 2025-26 (sample)", trackPublic: false,
    };
    await tx.insert(privateCompanyProfiles).values({ instrumentId, ...profile })
      .onConflictDoUpdate({ target: privateCompanyProfiles.instrumentId, set: { ...profile, updatedAt: new Date() } });

    await tx.insert(dealerQuotes).values(indications.map((price, index) => ({
      id: demoId(`dealer-quote:${orgId}:${key}:${index}`), instrumentId, site: `Sample dealer ${index + 1}`,
      url: "", price, observedAt: new Date(`${addDaysIso(today, -(index * 2 + 1))}T14:00:00+05:30`),
    }))).onConflictDoUpdate({ target: dealerQuotes.id, set: { price: sql`excluded.price`, observedAt: sql`excluded.observed_at` } });
    await tx.insert(unlistedQuotes).values([base * .92, base, base * 1.13].map((price, index) => ({
      id: demoId(`quote:${orgId}:${key}:${index}`), instrumentId, sourceName: `Sample indication ${index + 1}`,
      price: Math.round(price), observedOn: addDaysIso(today, -(index + 1) * 3),
    }))).onConflictDoUpdate({ target: unlistedQuotes.id, set: { observedOn: sql`excluded.observed_on` } });

    if (firm) {
      const id = demoId(`event:private:${key}`);
      const publishedAt = new Date(`${addDaysIso(today, key === "unlisted-a" ? -2 : -4)}T10:00:00+05:30`);
      const content = { createdByOrgId: orgId, title, summary, publishedAt };
      await tx.insert(events).values({
        id, ...content, type: "news", sourceName: "Sample scenario", severity: 2, severityReason: "Sample classification",
        dedupeHash: `demo:private:${key}`, status: "classified", raw: { demo: true },
      }).onConflictDoUpdate({ target: events.id, set: content });
      await tx.insert(eventEntities).values({ eventId: id, instrumentId, relation: "subject" }).onConflictDoNothing();
    }
  }
  return idOf;
}
