import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Tx } from "@/lib/db/client";
import { getHeldPrivateInstrument, saveHeldInstrumentQuote } from "@/lib/db/queries/instrument-quotes";
import { loadPortfolioData } from "@/lib/db/queries/portfolio";
import * as schema from "@/lib/db/schema";
import { refreshYahoo } from "@/lib/jobs/prices";
import { asUser, createTestDb } from "../helpers/pglite";

const { chart, getDb, withUser } = vi.hoisted(() => ({ chart: vi.fn(), getDb: vi.fn(), withUser: vi.fn() }));
vi.mock("yahoo-finance2", () => ({ default: class { chart = chart; } }));
vi.mock("@/lib/db/client", () => ({ getDb, withUser }));

const owner = "00000000-0000-4000-a000-000000000001";
const outsider = "00000000-0000-4000-a000-000000000002";
const statementDate = "2026-12-11";
const closeDate = "2026-12-14";
const day = new Date(`${closeDate}T14:30:00Z`);
let db: Awaited<ReturnType<typeof createTestDb>>;
let orm: ReturnType<typeof drizzle<typeof schema>>;
let orgId: string;
let instrumentId: string;

beforeAll(async () => {
  vi.stubEnv("ALLOW_UNLICENSED_PRICES", "true");
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-15T03:00:00Z"));
  db = await createTestDb();
  orm = drizzle(db, { schema });
  getDb.mockReturnValue(orm);
  withUser.mockImplementation((id: string, read: (tx: Tx) => Promise<unknown>) =>
    asUser(db, id, (q) => read(drizzle(q, { schema }) as unknown as Tx)));
  const [org, other] = await orm.insert(schema.orgs).values([
    { name: "Owner workspace", type: "pms" },
    { name: "Other workspace", type: "pms" },
  ]).returning();
  orgId = org.id;
  await orm.insert(schema.memberships).values([{ orgId, userId: owner }, { orgId: other.id, userId: outsider }]);
  const [instrument] = await orm.insert(schema.instruments).values({
    ownerOrgId: orgId, type: "unlisted_equity", name: "Private statement holding", quoteSymbol: "MC.PA", quoteCurrency: "EUR",
  }).returning();
  instrumentId = instrument.id;
  const [client] = await orm.insert(schema.clients).values({ orgId, name: "Client" }).returning();
  const [portfolio] = await orm.insert(schema.portfolios).values({
    orgId, clientId: client.id, name: "Broker account", source: "broker_csv", asOf: statementDate,
  }).returning();
  await orm.insert(schema.holdings).values([
    { orgId, portfolioId: portfolio.id, instrumentId, quantity: 3, valueInr: 1200, asOf: statementDate },
    { orgId, portfolioId: portfolio.id, instrumentId, quantity: null, valueInr: 900, asOf: statementDate },
    { orgId, portfolioId: portfolio.id, instrumentId, quantity: 5, valueInr: 1700, asOf: "2026-12-15" },
  ]);
  await orm.insert(schema.prices).values([
    { instrumentId, date: statementDate, close: 400, source: "yahoo" },
    { instrumentId, date: closeDate, close: 500, source: "yahoo" },
    { instrumentId, date: "2026-12-15", close: 999, source: "amfi" },
  ]);
}, 60_000);

afterAll(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await db?.close();
});

function readPortfolio() {
  return asUser(db, owner, (q) => loadPortfolioData(drizzle(q, { schema }) as unknown as Tx, orgId, false));
}

it("values a quoted private holding with quantity at the latest eligible INR close", async () => {
  const { valued } = await readPortfolio();
  expect(valued.find(({ holding }) => holding.quantity === 3)).toMatchObject({ valueInr: 1500, asOf: closeDate });
  expect(valued.find(({ holding }) => holding.quantity === 5)).toMatchObject({ valueInr: 1700, asOf: "2026-12-15" });
});

it("keeps the statement value and date for a quoted private holding with no quantity", async () => {
  const { valued } = await readPortfolio();
  expect(valued.find(({ holding }) => holding.quantity === null)).toMatchObject({ valueInr: 900, asOf: statementDate });
});

it("stores converted closes from Yahoo when another symbol fails", async () => {
  await orm.insert(schema.instruments).values({
    name: "Another holding", type: "unlisted_equity", ownerOrgId: orgId, quoteSymbol: "BAD", quoteCurrency: "INR",
  });
  const [usd, eur] = await Promise.all([
    orm.insert(schema.macroSeries).values({
      code: "DEXINUS", name: "USD / INR", unit: "INR per USD", source: "fred", moveRule: {},
    }).returning().then(([row]) => row),
    orm.query.macroSeries.findFirst({ where: eq(schema.macroSeries.code, "DEXUSEU") }),
  ]);
  await orm.insert(schema.macroObservations).values([
    { seriesId: usd.id, date: statementDate, value: 85 },
    { seriesId: eur!.id, date: closeDate, value: 1.2 },
  ]);
  chart.mockImplementation(async (symbol: string) => {
    if (symbol === "BAD") throw new Error("Unavailable");
    return { quotes: [{ date: day, close: 10 }] };
  });

  await expect(refreshYahoo()).resolves.toEqual({ prices: 1, failed: 1 });
  expect(chart.mock.calls.map(([symbol]) => symbol)).toEqual(expect.arrayContaining(["BAD", "MC.PA"]));
  const { valued } = await readPortfolio();
  expect(valued.find(({ holding }) => holding.quantity === 3)).toMatchObject({ valueInr: 3060, asOf: closeDate });
});

it("scopes owner edits and clears previously stored Yahoo closes with the settings", async () => {
  const clear = { quoteSymbol: null, quoteCurrency: null } as const;
  await expect(getHeldPrivateInstrument(outsider, orgId, instrumentId)).resolves.toBeUndefined();
  await expect(saveHeldInstrumentQuote(outsider, orgId, instrumentId, clear)).resolves.toBe(false);
  await expect(saveHeldInstrumentQuote(owner, orgId, instrumentId, clear)).resolves.toBe(true);
  const quotes = await orm.select().from(schema.prices).where(eq(schema.prices.instrumentId, instrumentId));
  expect(quotes.map(({ source }) => source)).toEqual(["amfi"]);
  const { valued } = await readPortfolio();
  expect(valued.find(({ holding }) => holding.quantity === 3)).toMatchObject({ valueInr: 1200, asOf: statementDate });
});
