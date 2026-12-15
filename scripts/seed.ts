import "@/lib/env-load";
import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { and, eq, inArray, sql } from "drizzle-orm";
import { closeDb, getDb, type Tx } from "@/lib/db/client";
import { clients, eventEntities, eventFactors, events, holdings, memberships, orgs, portfolios, profiles } from "@/lib/db/schema";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { demoAccounts, samplePortfolioName } from "@/lib/auth/demo";
import { requireEnv } from "@/lib/env";
import { addDaysIso, istDateString } from "@/lib/format/dates";
import { matchWorkspace } from "@/lib/jobs/match-events";
import { sampleEvents } from "./data/events";
import { demoId, demoNumber } from "./seed-ids";
import { seedPrivateMarkets } from "./seed-private-markets";
import { seedReference } from "./seed-reference";

const names = [
  "Aarav Mehta", "Ananya Nair", "Kabir Shah", "Ishita Rao", "Neel Desai", "Diya Iyer", "Vivaan Kapoor",
  "Aditi Menon", "Rohan Kulkarni", "Myra Bhat", "Arjun Reddy", "Sana Sheikh", "Vihaan Joshi", "Avni Patel",
  "Reyansh Sethi", "Nisha Bansal", "Ishan Sinha", "Mira Agarwal", "Aditya Bose", "Tara Khanna",
  "Ayaan Thomas", "Riya Sood", "Dhruv Chatterjee", "Kavya Fernandes", "Dev Anand",
];
const countries = ["AE", "US", "GB", "SG"];
/** Demo materiality threshold: high enough that broad factor touches do not flag every client. */
const DEMO_THRESHOLD_PCT = 5;

type Allocation = readonly (readonly [key: string, weight: number])[];
/**
 * Distinct client mandates so events split the book: a bank event lands on the
 * financials-heavy clients, a pharma tariff on the healthcare ones, and so on.
 */
const archetypes: { name: string; country?: string; allocation: Allocation }[] = [
  { name: "Financials heavy", allocation: [["HDFCBANK", 14], ["ICICIBANK", 12], ["banking", 20], ["KOTAKBANK", 7], ["BAJFINANCE", 7], ["SBIN", 6], ["index", 14], ["northstar", 12], ["unlisted-b", 3]] },
  { name: "Technology and US revenue", country: "US", allocation: [["INFY", 13], ["TCS", 12], ["HCLTECH", 8], ["WIPRO", 4], ["tech", 22], ["flexi", 14], ["kestrel", 9], ["index", 10], ["unlisted-a", 4]] },
  { name: "Healthcare", allocation: [["SUNPHARMA", 12], ["DRREDDY", 10], ["CIPLA", 8], ["DIVISLAB", 6], ["TORNTPHARM", 5], ["mid", 15], ["flexi", 18], ["balanced", 16], ["northstar", 8]] },
  { name: "Energy, utilities and infrastructure", allocation: [["RELIANCE", 12], ["ONGC", 9], ["BPCL", 5], ["NTPC", 8], ["POWERGRID", 6], ["LT", 8], ["banyan", 16], ["balanced", 14], ["mid", 8], ["unlisted-b", 5]] },
  { name: "Conservative funds", allocation: [["balanced", 34], ["index", 30], ["flexi", 24], ["banking", 8], ["HDFCBANK", 4]] },
  { name: "Consumer and travel", allocation: [["INDIGO", 10], ["TITAN", 8], ["HINDUNILVR", 8], ["ITC", 8], ["ASIANPAINT", 8], ["MARUTI", 7], ["M&M", 6], ["flexi", 20], ["kestrel", 10], ["unlisted-a", 4]] },
  { name: "Mid cap and manufacturing", allocation: [["mid", 24], ["banyan", 20], ["kestrel", 10], ["POLYCAB", 6], ["TATASTEEL", 6], ["JSWSTEEL", 6], ["HAL", 7], ["BEL", 5], ["unlisted-a", 5], ["index", 6]] },
];
/** The demo investor keeps a mixed book so look-through paths such as "HDFC Bank via Parag Parikh Flexi Cap Fund" appear. */
const investorAllocation: Allocation = [
  ["HDFCBANK", 10], ["flexi", 24], ["northstar", 12], ["INFY", 8], ["INDIGO", 6], ["RELIANCE", 7],
  ["SUNPHARMA", 6], ["mid", 10], ["banking", 8], ["balanced", 5], ["unlisted-a", 4],
];
// "org:firm" is the original demo firm. It now holds real client data (is_demo = false), so the
// sample firm uses its own key and the seed never writes into that org again.
const firmId = demoId("org:sample-firm");
const investorId = demoId("org:investor");

async function ensureDemoUser(email: string, fullName: string, password: string) {
  const db = getDb();
  const admin = createSupabaseAdmin();
  const [existing] = await db.execute<{ id: string }>(sql`select id from auth.users where email = ${email}`);
  if (existing) return existing.id;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: fullName } });
  if (error || !data.user) throw new Error(`Could not provision ${email}. Auth status: ${error?.status ?? "unknown"}.`);
  return data.user.id;
}

async function seedPortfolio(tx: Tx, reference: Awaited<ReturnType<typeof seedReference>>, today: string, orgId: string, name: string, i: number) {
  const clientId = demoId(`client:${orgId}:${i}`);
  const archetype = archetypes[i % archetypes.length];
  const firmClient = orgId === firmId;
  const countryCode = !firmClient ? "IN" : archetype.country && i % 2 === 1 ? archetype.country : i % 5 < 2 ? countries[i % countries.length] : "IN";
  const residency = countryCode === "IN" ? "resident" as const : "nri" as const;
  await tx.insert(clients).values({ id: clientId, orgId, name, countryCode, residency })
    .onConflictDoUpdate({ target: clients.id, set: { countryCode, residency } });
  const portfolioId = demoId(`portfolio:${clientId}`);
  await tx.insert(portfolios).values({
    id: portfolioId, orgId, clientId, name: samplePortfolioName, source: "manual", asOf: today,
  }).onConflictDoUpdate({ target: portfolios.id, set: { asOf: today } });
  const allocation = firmClient ? archetype.allocation : investorAllocation;
  // Archetypes change the number of positions, so stale rows from an older seed are cleared first.
  await tx.delete(holdings).where(eq(holdings.portfolioId, portfolioId));
  const total = orgId === investorId ? 8_750_000 : i === 0 ? 5_000_000 : i === 24 ? 120_000_000 : Math.round(5_000_000 + demoNumber(name) * 114_000_000);
  const allocations = allocation.map(([key, weight]) => ({ key, weight: weight * (.75 + demoNumber(`${name}:${key}`) * .5) }));
  const sumWeights = allocations.reduce((sum, row) => sum + row.weight, 0);
  await tx.insert(holdings).values(allocations.map(({ key, weight }, j) => {
    const instrumentId = reference.idOf.get(key);
    if (!instrumentId) throw new Error(`Holding instrument ${key} is missing.`);
    const valueInr = Math.round(total * weight / sumWeights);
    const close = reference.lastPrices.get(key) ?? (key === "unlisted-a" ? 450 : 860);
    return {
      id: demoId(`holding:${clientId}:${j}`), orgId, portfolioId, instrumentId, valueInr,
      quantity: valueInr / close, avgCost: Math.round(close * .86 * 100) / 100,
      asOf: today, acquiredOn: addDaysIso(today, -80 - Math.round(demoNumber(`${name}:${j}`) * 880)),
      nriRoute: countryCode === "IN" ? null : j % 3 === 0 ? "non_repatriable" as const : "repatriable" as const,
      fundingAccount: countryCode === "IN" ? null : j % 3 === 0 ? "NRO" as const : "NRE" as const,
    };
  })).onConflictDoUpdate({
    target: holdings.id,
    set: { quantity: sql`excluded.quantity`, avgCost: sql`excluded.avg_cost`, valueInr: sql`excluded.value_inr`, asOf: today, acquiredOn: sql`excluded.acquired_on` },
  });
}

async function main() {
  const password = requireEnv("DEMO_PASSWORD");
  let adminPassword = process.env.DEMO_ADMIN_PASSWORD;
  if (!adminPassword) {
    adminPassword = randomBytes(24).toString("base64url");
    appendFileSync(".env.local", `\nDEMO_ADMIN_PASSWORD=${adminPassword}\n`, { mode: 0o600 });
  }
  if (adminPassword === password || adminPassword.length < 16) throw new Error("Use a distinct DEMO_ADMIN_PASSWORD of at least 16 characters.");
  const [firmUser, investorUser, adminUser] = await Promise.all([
    ensureDemoUser(demoAccounts.firm.email, demoAccounts.firm.name, password),
    ensureDemoUser(demoAccounts.investor.email, demoAccounts.investor.name, password),
    ensureDemoUser(demoAccounts.admin.email, demoAccounts.admin.name, adminPassword),
  ]);
  const today = istDateString();
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('lookthrough-demo-seed'))`);
    const blocked = await tx.select({ id: orgs.id }).from(orgs)
      .where(and(inArray(orgs.id, [firmId, investorId]), eq(orgs.isDemo, false)));
    if (blocked.length) throw new Error("A sample org id belongs to a real workspace. Nothing was written.");
    const reference = await seedReference(tx, today);
    await tx.insert(orgs).values([
      { id: firmId, name: demoAccounts.firm.name, type: "pms", isDemo: true, sebiRegNo: "INP000000000 (demo)" },
      { id: investorId, name: demoAccounts.investor.name, type: "individual", isDemo: true },
    ]).onConflictDoNothing();
    await tx.update(orgs).set({ materialityThresholdPct: DEMO_THRESHOLD_PCT }).where(eq(orgs.id, firmId));
    await tx.insert(profiles).values([
      { userId: firmUser, fullName: demoAccounts.firm.name },
      { userId: investorUser, fullName: demoAccounts.investor.name },
      { userId: adminUser, fullName: demoAccounts.admin.name, isPlatformAdmin: true },
    ]).onConflictDoNothing();
    await tx.update(profiles).set({ isPlatformAdmin: true }).where(eq(profiles.userId, adminUser));
    await tx.insert(memberships).values([
      { userId: firmUser, orgId: firmId }, { userId: investorUser, orgId: investorId }, { userId: adminUser, orgId: firmId },
    ]).onConflictDoNothing();
    const realMemberships = await tx.select({ orgId: memberships.orgId }).from(memberships)
      .innerJoin(orgs, eq(orgs.id, memberships.orgId))
      .where(and(inArray(memberships.userId, [firmUser, investorUser]), eq(orgs.isDemo, false)));
    if (realMemberships.length) throw new Error("A shared sample account belongs to a real workspace. Remove that membership first.");
    const firmInstruments = await seedPrivateMarkets(tx, today, firmId, true);
    const investorInstruments = await seedPrivateMarkets(tx, today, investorId, false);
    const firmReference = { ...reference, idOf: new Map([...reference.idOf, ...firmInstruments]) };
    const investorReference = { ...reference, idOf: new Map([...reference.idOf, ...investorInstruments]) };
    for (const [i, name] of names.entries()) await seedPortfolio(tx, firmReference, today, firmId, name, i);
    await seedPortfolio(tx, investorReference, today, investorId, "Me", 0);
    for (const sample of sampleEvents) {
      const id = demoId(`event:${sample.key}`);
      const publishedAt = sample.daysAgo ? new Date(`${addDaysIso(today, -sample.daysAgo)}T10:00:00+05:30`)
        : new Date(Math.min(Date.now(), Date.parse(`${today}T00:05:00+05:30`)));
      await tx.insert(events).values({
        id, type: sample.type, title: sample.title, summary: sample.summary, sourceName: "Sample scenario",
        publishedAt, severity: sample.severity, severityReason: "Sample classification",
        dedupeHash: `demo:${sample.key}`, status: "classified", raw: { demo: true },
      }).onConflictDoUpdate({ target: events.id, set: { publishedAt, title: sample.title, summary: sample.summary } });
      for (const symbol of sample.symbols ?? []) {
        const instrumentId = reference.idOf.get(symbol);
        if (instrumentId) await tx.insert(eventEntities).values({ eventId: id, instrumentId }).onConflictDoNothing();
      }
      for (const [slug, direction] of sample.factors ?? []) {
        const factorId = reference.factorMap.get(slug);
        if (factorId) await tx.insert(eventFactors).values({ eventId: id, factorId, direction, magnitude: sample.severity }).onConflictDoNothing();
      }
    }
  });
  const [firm, investor] = await Promise.all([matchWorkspace(firmId, false), matchWorkspace(investorId, false)]);
  await db.update(events).set({ status: "matched" }).where(and(eq(events.sourceName, "Sample scenario"), eq(events.status, "classified")));
  console.log(`Seeded 25 firm clients and one investor. Firm: ${firm.cards} cards. Investor: ${investor.cards} cards.`);
}

main().catch((error: unknown) => {
  const cause = error && typeof error === "object" && "cause" in error ? error.cause : error;
  const code = cause && typeof cause === "object" && "code" in cause ? cause.code : null;
  // Database errors can contain connection parameters and SQL values.
  const message = error instanceof Error && !("query" in error) && !code ? error.message : `Database error (${code ?? "unknown"}).`;
  console.error(`Demo seed failed: ${message}`);
  process.exitCode = 1;
}).finally(closeDb);
