import { eq, sql } from "drizzle-orm";
import { drizzle, type PgliteDatabase } from "drizzle-orm/pglite";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema";
import { getEvent, getEvents, getToday } from "@/lib/db/queries/events";
import { privateCompanyQuery } from "@/lib/ingestion/sources/private-companies";
import { ingestPrivateNews } from "@/lib/jobs/private-news";
import { upgradeCardNarratives } from "@/lib/llm/upgrade-cards";
import { classifyPrivateHeadline, privateCompanySearch } from "@/lib/private-markets/news";
import { asUser, createTestDb } from "../helpers/pglite";

const { getDb, withUser } = vi.hoisted(() => ({ getDb: vi.fn(), withUser: vi.fn() }));
vi.mock("@/lib/db/client", () => ({ getDb, withUser }));

let db: Awaited<ReturnType<typeof createTestDb>>;
let orm: PgliteDatabase<typeof schema>;

beforeAll(async () => {
  db = await createTestDb();
  orm = drizzle(db, { schema });
  getDb.mockReturnValue(orm);
  withUser.mockImplementation((userId, run) => orm.transaction(async (tx) => {
    await tx.execute(sql`select set_config('request.jwt.claims', ${JSON.stringify({ sub: userId })}, true)`);
    await tx.execute(sql`set local role authenticated`);
    return run(tx);
  }));
}, 60_000);

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
afterAll(async () => { await db?.close(); });

it("uses the short public name and blocks any case-insensitive client name token of at least three characters", () => {
  const profile = { legalName: "Aster Aerospace Pvt. Ltd.", instrumentName: "Confidential label" };
  expect(privateCompanyQuery(profile, ["Jo Li", "Anita Rao"])).toBe('"Aster Aerospace" when:1d');
  expect(privateCompanyQuery({ ...profile, legalName: " " }, ["Anita Rao"])).toBe('"Confidential label" when:1d');
  expect(() => privateCompanyQuery(profile, ["ali ASTER-Khan"])).toThrow("Private news query blocked by the privacy check.");
  expect(() => privateCompanyQuery(profile, ["Ann Space"])).toThrow(/privacy check/);
});

it("blocks the workspace name and internal identifiers in a public name field", () => {
  const profile = { legalName: null, instrumentName: "Aster Aerospace", orgName: "Confidential Firm", ownerOrgId: "org-123" };
  const clients = [{ name: "Adeline Secret", id: "client-456" }];
  for (const legalName of ["Confidential Firm Aerospace", "Aster org-123", "Aster client-456"]) {
    expect(() => privateCompanySearch({ ...profile, legalName }, clients)).toThrow(/privacy check/);
  }
});

it.each(["CRISIL", "ICRA", "CARE", "India Ratings", "Acuité", "Infomerics", "Brickwork"])("flags a credit action from %s", (agency) => {
  expect(classifyPrivateHeadline(`${agency} reaffirms the Aster Aerospace rating`)).toEqual({
    severity: 2, severityReason: "Credit rating action",
  });
});

it("recognises IPO steps and keeps routine topics at severity one", () => {
  for (const step of ["DRHP", "IPO", "listing", "prospectus"]) {
    expect(classifyPrivateHeadline(`Aster Aerospace works on its ${step}`)).toEqual({
      severity: 2, severityReason: "IPO or listing development",
    });
  }
  expect(classifyPrivateHeadline("Aster Aerospace upgrades its plant")).toMatchObject({ severity: 1 });
  expect(classifyPrivateHeadline("Aster Aerospace discusses CRISIL research")).toMatchObject({ severity: 1 });
});

it("requests only opted-in public names and keeps a matched headline out of other firms and the sample", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T07:30:00Z"));
  vi.stubEnv("LLM_PROVIDER", "openai");
  vi.stubEnv("LLM_API_KEY", "test-key");
  const userA = "00000000-0000-0000-0000-00000000000a";
  const userB = "00000000-0000-0000-0000-00000000000b";
  const userSample = "00000000-0000-0000-0000-00000000000c";
  const [orgA, orgB, sample] = await orm.insert(schema.orgs).values([
    { name: "Confidential Firm", type: "pms" },
    { name: "Other Firm", type: "pms" },
    { name: "Public Sample", type: "pms", isDemo: true },
  ]).returning();
  await orm.insert(schema.memberships).values([
    { orgId: orgA.id, userId: userA }, { orgId: orgB.id, userId: userB },
    { orgId: sample.id, userId: userSample }, { orgId: sample.id, userId: userA },
  ]);
  const [client] = await orm.insert(schema.clients).values({ orgId: orgA.id, name: "Adeline Secret" }).returning();
  const [portfolio] = await orm.insert(schema.portfolios).values({
    orgId: orgA.id, clientId: client.id, name: "Private statement", source: "manual", asOf: "2026-12-15",
  }).returning();
  const [companyA, companyB, blocked, disabled, bond, shared] = await orm.insert(schema.instruments).values([
    { ownerOrgId: orgA.id, name: "Internal display name", type: "unlisted_equity" },
    { ownerOrgId: orgB.id, name: "Aster Aerospace Ltd.", type: "unlisted_equity" },
    { ownerOrgId: orgA.id, name: "Blocked instrument", type: "unlisted_equity" },
    { ownerOrgId: sample.id, name: "Sample company", type: "unlisted_equity" },
    { ownerOrgId: orgA.id, name: "Bond issuer", type: "bond" },
    { name: "Shared instrument", type: "unlisted_equity" },
  ]).returning();
  await orm.insert(schema.privateCompanyProfiles).values([
    { instrumentId: companyA.id, legalName: "Aster Aerospace Private Limited", trackPublic: true },
    { instrumentId: companyB.id, trackPublic: false },
    { instrumentId: blocked.id, legalName: "ADELINE Services Ltd.", trackPublic: true },
    { instrumentId: disabled.id, trackPublic: false },
    { instrumentId: bond.id, trackPublic: true },
    { instrumentId: shared.id, trackPublic: true },
  ]);
  const value = 9876543;
  await orm.insert(schema.holdings).values({
    orgId: orgA.id, portfolioId: portfolio.id, instrumentId: companyA.id, valueInr: value, asOf: "2026-12-15",
  });

  const title = "Aster Aerospace submits DRHP";
  const rss = `<rss><channel>
    <item><title>${title} - Example Press</title><pubDate>Tue, 15 Dec 2026 07:00:00 GMT</pubDate></item>
    <item><title>Another company lists - Example Press</title><pubDate>Tue, 15 Dec 2026 07:00:00 GMT</pubDate></item>
  </channel></rss>`;
  const fetchMock = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>(async () => new Response(rss));
  vi.stubGlobal("fetch", fetchMock);

  expect(await ingestPrivateNews()).toEqual({ observed: 1, added: 1, failed: 1, impacts: 1, cards: 2 });
  expect(await upgradeCardNarratives(null, 10)).toMatchObject({ attempted: 0 });
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0];
  expect(url.href).toBe("https://news.google.com/rss/search?q=%22Aster+Aerospace%22+when%3A1d&hl=en-IN&gl=IN&ceid=IN%3Aen");
  expect(init.body).toBeUndefined();
  const request = JSON.stringify({ url: url.href, init });
  for (const privateValue of [orgA.id, orgA.name, client.id, client.name, String(value), companyA.id, companyA.name]) {
    expect(request).not.toContain(privateValue);
  }

  const [event] = await orm.select().from(schema.events);
  expect(event).toMatchObject({ title, type: "news", severity: 2, status: "classified", createdByOrgId: orgA.id });
  expect(await orm.select().from(schema.eventEntities)).toEqual([
    { eventId: event.id, instrumentId: companyA.id, relation: "subject" },
  ]);
  expect((await orm.select().from(schema.privateCompanyProfiles)
    .where(eq(schema.privateCompanyProfiles.instrumentId, companyA.id)))[0].ipoStatus).toBe("private");

  const owner = { user: { id: userA }, org: orgA };
  expect((await getEvents(owner, { q: "Aster", scope: "all" })).rows.map((row) => row.event.id)).toEqual([event.id]);
  expect((await getToday(owner)).cards.map((row) => row.eventId)).toEqual([event.id]);
  for (const [userId, org] of [[userB, orgB], [userSample, sample], [userA, sample]] as const) {
    const scope = { user: { id: userId }, org };
    expect((await getEvents(scope, { q: "Aster", scope: "all" })).rows).toEqual([]);
    expect(await getToday(scope)).toMatchObject({ cards: [], additional: [] });
    expect(await getEvent(scope, event.id)).toBeNull();
  }
  for (const table of ["events", "event_entities", "impact_cards", "impacts"]) {
    expect((await asUser(db, userA, (q) => q.query(`SELECT * FROM ${table}`))).rows.length).toBeGreaterThan(0);
    expect((await asUser(db, userB, (q) => q.query(`SELECT * FROM ${table}`))).rows).toEqual([]);
    expect((await asUser(db, userSample, (q) => q.query(`SELECT * FROM ${table}`))).rows).toEqual([]);
  }

  await orm.update(schema.privateCompanyProfiles).set({ trackPublic: true }).where(eq(schema.privateCompanyProfiles.instrumentId, companyB.id));
  expect(await ingestPrivateNews()).toMatchObject({ observed: 2, added: 1, failed: 1 });
  expect(await ingestPrivateNews()).toMatchObject({ observed: 2, added: 0, failed: 1 });
  const events = await orm.select().from(schema.events);
  expect(new Set(events.map(({ createdByOrgId }) => createdByOrgId))).toEqual(new Set([orgA.id, orgB.id]));
  expect(new Set(events.map(({ dedupeHash }) => dedupeHash)).size).toBe(2);
}, 25_000);
