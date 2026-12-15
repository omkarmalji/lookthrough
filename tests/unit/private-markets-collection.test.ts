import { drizzle } from "drizzle-orm/pglite";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema";
import { bootstrapPrivateCompanyProfiles } from "@/lib/db/queries/private-markets";
import { collectDealerQuotes } from "@/lib/jobs/private-quotes";
import { createTestDb } from "../helpers/pglite";

const { getDb } = vi.hoisted(() => ({ getDb: vi.fn() }));
vi.mock("@/lib/db/client", () => ({ getDb }));

let db: Awaited<ReturnType<typeof createTestDb>>;
let instrumentId: string;
const source = { site: "sharescart", url: "https://sharescart.com/unlisted-shares/public-company" } as const;
const orgEmail = "owner@example.test";
const instrumentName = "Exact company name";

beforeAll(async () => {
  db = await createTestDb();
  getDb.mockReturnValue(drizzle(db, { schema }));
  await db.exec("CREATE TABLE auth.users (id uuid PRIMARY KEY, email text NOT NULL);");
  const { rows: [org] } = await db.query<{ id: string }>("INSERT INTO orgs (name, type) VALUES ('Confidential Org', 'pms') RETURNING id");
  const { rows: [owner] } = await db.query<{ id: string }>(
    "INSERT INTO auth.users (id, email) VALUES (gen_random_uuid(), $1) RETURNING id", [orgEmail],
  );
  await db.query("INSERT INTO memberships (user_id, org_id) VALUES ($1, $2)", [owner.id, org.id]);
  const { rows: [instrument] } = await db.query<{ id: string }>(
    "INSERT INTO instruments (type, name, owner_org_id) VALUES ('unlisted_equity', $1, $2) RETURNING id",
    [instrumentName, org.id],
  );
  await db.query("INSERT INTO instruments (type, name) VALUES ('unlisted_equity', $1)", [instrumentName]);
  instrumentId = instrument.id;
});

afterEach(async () => {
  if (vi.isFakeTimers()) await vi.runAllTimersAsync();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

afterAll(async () => { await db?.close(); });

it("bootstraps only an exact owner-scoped match and applies profile changes atomically", async () => {
  const match = { org_email: orgEmail, instrument_name: instrumentName };
  expect(await bootstrapPrivateCompanyProfiles([{ match, profile: { legalName: "Public Company Ltd", quoteSources: [source] } }])).toBe(1);
  await expect(bootstrapPrivateCompanyProfiles([
    { match, profile: { sector: "Changed Sector" } },
    { match: { ...match, instrument_name: instrumentName.toUpperCase() }, profile: {} },
  ])).rejects.toMatchObject({ row: 2 });
  const query = "SELECT instrument_id, legal_name, sector, track_public FROM private_company_profiles";
  expect((await db.query(query)).rows).toEqual([
    { instrument_id: instrumentId, legal_name: "Public Company Ltd", sector: null, track_public: false },
  ]);
  await bootstrapPrivateCompanyProfiles([{ match, profile: { sector: "Testing" } }]);
  expect((await db.query(query)).rows).toEqual([
    { instrument_id: instrumentId, legal_name: "Public Company Ltd", sector: "Testing", track_public: false },
  ]);
});

it("requests only opted-in public URLs and persists a flagged daily quote without changing valuation quotes", async () => {
  vi.stubEnv("ENABLE_DEALER_QUOTES", "true");
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"], shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2026-12-15T08:00:00Z"));
  await db.query("INSERT INTO private_company_profiles (instrument_id, quote_sources) VALUES ($1, $2) ON CONFLICT (instrument_id) DO UPDATE SET track_public = false, quote_sources = excluded.quote_sources",
    [instrumentId, JSON.stringify([source])]);

  let price = 100;
  const fetch = vi.fn(async (url: URL) => url.pathname === "/robots.txt" ? new Response("") :
    new Response("<p>Current Price</p><span>₹" + price + "</span>"));
  vi.stubGlobal("fetch", fetch);
  expect(await collectDealerQuotes()).toEqual({ stored: 0, flagged: 0, skipped: 0, failed: 0 });
  expect(fetch).not.toHaveBeenCalled();

  await db.query("UPDATE private_company_profiles SET track_public = true WHERE instrument_id = $1", [instrumentId]);
  await db.query("INSERT INTO unlisted_quotes (instrument_id, source_name, price, observed_on) VALUES ($1, 'Statement', 80, '2026-12-01')", [instrumentId]);
  await db.query("INSERT INTO dealer_quotes (instrument_id, site, url, price, observed_at) VALUES ($1, $2, $3, 100, '2026-12-14 08:00Z')",
    [instrumentId, source.site, source.url]);
  price = 160;
  expect(await collectDealerQuotes()).toEqual({ stored: 1, flagged: 1, skipped: 0, failed: 0 });
  expect(await collectDealerQuotes()).toEqual({ stored: 1, flagged: 1, skipped: 0, failed: 0 });
  expect(fetch.mock.calls.map(([url]) => url.href)).toEqual([
    "https://sharescart.com/robots.txt", source.url, "https://sharescart.com/robots.txt", source.url,
  ]);
  expect((await db.query("SELECT price::int, flagged FROM dealer_quotes ORDER BY observed_on")).rows).toEqual([
    { price: 100, flagged: false }, { price: 160, flagged: true },
  ]);
  expect((await db.query("SELECT price::int FROM unlisted_quotes")).rows).toEqual([{ price: 80 }]);
});
