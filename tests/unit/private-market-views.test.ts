import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Tx } from "@/lib/db/client";
import { getPrivateHolding, getPrivateMarkets } from "@/lib/db/queries/private-market-views";
import { createWorkspace } from "@/lib/db/queries/workspaces";
import * as schema from "@/lib/db/schema";
import { addDaysIso, istDateString } from "@/lib/format/dates";
import { refreshDemoDates } from "@/lib/jobs/refresh-demo";
import { seedPrivateMarkets } from "@/scripts/seed-private-markets";
import { asUser, createTestDb } from "../helpers/pglite";

const { getDb, withUser } = vi.hoisted(() => ({ getDb: vi.fn(), withUser: vi.fn() }));
vi.mock("@/lib/db/client", () => ({ getDb, withUser }));

const now = new Date();
const today = istDateString(now);
const firmUser = { id: "00000000-0000-4000-a000-000000000001" };
const investorUser = { id: "00000000-0000-4000-a000-000000000002" };
const newUser = { id: "00000000-0000-4000-a000-000000000003" };
let db: Awaited<ReturnType<typeof createTestDb>>;
let firm: typeof schema.orgs.$inferSelect;
let investor: typeof schema.orgs.$inferSelect;
let cedarId: string;

beforeAll(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
  db = await createTestDb();
  const orm = drizzle(db, { schema });
  getDb.mockReturnValue(orm);
  withUser.mockImplementation((userId: string, read: (tx: Tx) => Promise<unknown>) =>
    asUser(db, userId, (q) => read(drizzle(q, { schema }) as unknown as Tx)));
  [firm, investor] = await orm.insert(schema.orgs).values([
    { name: "Sample firm", type: "pms", isDemo: true },
    { name: "Sample investor", type: "individual", isDemo: true },
  ]).returning();
  await orm.insert(schema.memberships).values([{ orgId: firm.id, userId: firmUser.id }, { orgId: investor.id, userId: investorUser.id }]);

  const seed = (org: typeof firm) => orm.transaction((tx) =>
    seedPrivateMarkets(tx as unknown as Tx, today, org.id, org.type === "pms"));
  await seed(firm);
  const firmInstruments = await seed(firm);
  const investorInstruments = await seed(investor);
  cedarId = firmInstruments.get("unlisted-a")!;

  for (const [org, instrumentId] of [[firm, cedarId], [investor, investorInstruments.get("unlisted-a")!]] as const) {
    const [client] = await orm.insert(schema.clients).values({ orgId: org.id, name: "Sample client" }).returning();
    const [portfolio] = await orm.insert(schema.portfolios).values({
      orgId: org.id, clientId: client.id, name: "Sample portfolio", asOf: today, source: "manual",
    }).returning();
    await orm.insert(schema.holdings).values([20, 30].map((quantity) => ({
      orgId: org.id, portfolioId: portfolio.id, instrumentId, quantity, valueInr: quantity * 450, asOf: today,
    })));
  }
  await orm.insert(schema.unlistedQuotes).values({
    instrumentId: cedarId, price: 420, sourceName: "Sample statement", observedOn: addDaysIso(today, -3),
  });
}, 60_000);

afterAll(async () => {
  vi.useRealTimers();
  await db?.close();
});

it("lists statement and estimated values with a previous mark and counts distinct clients", async () => {
  const { rows: [row] } = await getPrivateMarkets({ user: firmUser, org: firm });
  expect(row).toMatchObject({
    valueInr: 22_500, markValue: 22_550, clientCount: 1, profile: { trackPublic: false },
    current: { mark: 451, sources: 3, low: 439, high: 462 },
    headline: { title: "Cedar Mobility appoints advisers for a planned IPO" },
  });
  expect(row.changePct).toBeCloseTo((451 / 445 - 1) * 100);
});

it("shows daily medians, keeps seed runs idempotent and hides firm sample news from the investor", async () => {
  const detail = await getPrivateHolding({ user: firmUser, org: firm }, cedarId);
  // History merges statement indications with unflagged dealer quotes, so it ends at the newest dealer quote.
  expect(detail?.history.at(-1)).toMatchObject({ close: 462 });
  expect(detail?.history.find(({ date }) => date === addDaysIso(today, -3))).toBeDefined();
  expect(detail?.quotes).toHaveLength(3);
  expect(detail?.timeline).toHaveLength(1);
  expect(detail?.holders).toHaveLength(1);

  const scope = { user: investorUser, org: investor };
  expect(await getPrivateHolding(scope, cedarId)).toBeNull();
  const { rows: [row] } = await getPrivateMarkets(scope);
  expect(row.headline).toBeUndefined();
  expect((await getPrivateHolding(scope, row.instrument.id))?.timeline).toEqual([]);
});

it("copies sample unlisted holdings and portfolio quote history during onboarding", async () => {
  const result = await createWorkspace(newUser.id, "New owner", { name: "New firm", type: "pms" }, true);
  expect(result).toMatchObject({ created: true, copied: true });
  const scope = { user: newUser, org: { id: result.orgId!, isDemo: false } };
  const { rows: [row] } = await getPrivateMarkets(scope);
  expect(row.instrument).toMatchObject({ name: "Cedar Mobility Private Limited", ownerOrgId: result.orgId });
  expect(row.instrument.id).not.toBe(cedarId);
  expect(row.valueInr).toBe(22_500);
  const detail = await getPrivateHolding(scope, row.instrument.id);
  expect(detail?.history).toHaveLength(3);
  expect(detail?.timeline).toEqual([]);
});

it("rolls sample dealer observations and sample firm news once per day", async () => {
  const yesterday = addDaysIso(today, -1);
  const orm = drizzle(db, { schema });
  await orm.transaction((tx) => seedPrivateMarkets(tx as unknown as Tx, yesterday, firm.id, true));
  await orm.insert(schema.events).values({
    type: "news", title: "Sample date anchor", sourceName: "Sample scenario", dedupeHash: "demo:brent",
    publishedAt: new Date(`${yesterday}T00:05:00+05:30`),
  });

  expect(await refreshDemoDates()).toMatchObject({ shiftedDays: 1 });
  expect(await refreshDemoDates()).toEqual({ shiftedDays: 0 });
  const detail = await getPrivateHolding({ user: firmUser, org: firm }, cedarId);
  expect(detail?.quotes[0].observedOn).toBe(yesterday);
  expect(istDateString(detail!.timeline[0].publishedAt)).toBe(addDaysIso(today, -2));
});
