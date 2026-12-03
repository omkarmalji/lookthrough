import "@/lib/env-load";
import { randomBytes } from "node:crypto";
import { appendFileSync } from "node:fs";
import { and, eq, sql } from "drizzle-orm";
import { closeDb, getDb, type Tx } from "@/lib/db/client";
import { clients, eventEntities, eventFactors, events, holdings, memberships, orgs, portfolios, profiles } from "@/lib/db/schema";
import { createSupabaseAdmin } from "@/lib/supabase/admin";
import { demoAccounts, samplePortfolioName } from "@/lib/auth/demo";
import { requireEnv } from "@/lib/env";
import { addDaysIso, istDateString } from "@/lib/format/dates";
import { matchWorkspace } from "@/lib/jobs/match-events";
import { sampleEvents } from "./data/events";
import { demoId, demoNumber } from "./seed-ids";
import { seedReference } from "./seed-reference";

const names = [
  "Aarav Mehta", "Ananya Nair", "Kabir Shah", "Ishita Rao", "Neel Desai", "Diya Iyer", "Vivaan Kapoor",
  "Aditi Menon", "Rohan Kulkarni", "Myra Bhat", "Arjun Reddy", "Sana Sheikh", "Vihaan Joshi", "Avni Patel",
  "Reyansh Sethi", "Nisha Bansal", "Ishan Sinha", "Mira Agarwal", "Aditya Bose", "Tara Khanna",
  "Ayaan Thomas", "Riya Sood", "Dhruv Chatterjee", "Kavya Fernandes", "Dev Anand",
];
const countries = ["AE", "US", "GB", "SG"];
const firmId = demoId("org:firm");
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
  const countryCode = i % 5 < 2 && orgId === firmId ? countries[i % countries.length] : "IN";
  await tx.insert(clients).values({
    id: clientId, orgId, name, countryCode, residency: countryCode === "IN" ? "resident" : "nri",
  }).onConflictDoNothing();
  const portfolioId = demoId(`portfolio:${clientId}`);
  await tx.insert(portfolios).values({
    id: portfolioId, orgId, clientId, name: samplePortfolioName, source: "manual", asOf: today,
  }).onConflictDoUpdate({ target: portfolios.id, set: { asOf: today } });
  const base = [
    ["HDFCBANK", 13], ["flexi", 24], ["INDIGO", 9], ["northstar", 12],
    ["SUNPHARMA", 8], ["INFY", 8], ["RELIANCE", 7],
  ] as const;
  const rotation = [
    ["index", "banyan", "unlisted-a"], ["banking", "mid", "unlisted-b"], ["tech", "kestrel", "unlisted-a"],
    ["balanced", "index", "unlisted-b"], ["mid", "banyan", "unlisted-b"],
  ][i % 5];
  const allocation: (readonly [string, number])[] = [
    ...base, [rotation[0], 8], [rotation[1], 7], [rotation[2], 4],
  ];
  const total = orgId === investorId ? 8_750_000 : i === 0 ? 5_000_000 : i === 24 ? 120_000_000 : Math.round(5_000_000 + demoNumber(name) * 114_000_000);
  const allocations = allocation.map(([key, weight]) => ({ key, weight: weight * (.65 + demoNumber(`${name}:${key}`) * .75) }));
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
    const reference = await seedReference(tx, today);
    await tx.insert(orgs).values([
      { id: firmId, name: demoAccounts.firm.name, type: "pms", isDemo: true, sebiRegNo: "INP000000000 (demo)" },
      { id: investorId, name: demoAccounts.investor.name, type: "individual", isDemo: true },
    ]).onConflictDoNothing();
    await tx.insert(profiles).values([
      { userId: firmUser, fullName: demoAccounts.firm.name },
      { userId: investorUser, fullName: demoAccounts.investor.name },
      { userId: adminUser, fullName: demoAccounts.admin.name, isPlatformAdmin: true },
    ]).onConflictDoNothing();
    await tx.update(profiles).set({ isPlatformAdmin: true }).where(eq(profiles.userId, adminUser));
    await tx.insert(memberships).values([
      { userId: firmUser, orgId: firmId }, { userId: investorUser, orgId: investorId }, { userId: adminUser, orgId: firmId },
    ]).onConflictDoNothing();
    for (const [i, name] of names.entries()) await seedPortfolio(tx, reference, today, firmId, name, i);
    await seedPortfolio(tx, reference, today, investorId, "Me", 0);
    for (const sample of sampleEvents) {
      const id = demoId(`event:${sample.key}`);
      const publishedAt = sample.daysAgo ? new Date(`${addDaysIso(today, -sample.daysAgo)}T10:00:00+05:30`) : new Date();
      await tx.insert(events).values({
        id, type: sample.type, title: sample.title, summary: sample.summary, sourceName: "Sample scenario",
        publishedAt, severity: sample.severity, severityReason: "Sample classification",
        dedupeHash: `demo:${sample.key}`, status: "classified", raw: { demo: true },
      }).onConflictDoUpdate({ target: events.id, set: { publishedAt } });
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
