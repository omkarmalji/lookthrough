import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db/client";
import { ensureNodes, refreshEstimates, writeIndexNode } from "@/lib/db/queries/estimates";
import { loadPortfolioData } from "@/lib/db/queries/portfolio";
import { mapRows } from "@/lib/imports/mapping";
import { asUser, createTestDb } from "../helpers/pglite";

const user = "00000000-0000-0000-0000-0000000000e1";
let pg: PGlite;
let db: DbOrTx;
let org: string;
const ids: Record<string, string> = {};

beforeAll(async () => {
  pg = await createTestDb();
  db = drizzle(pg, { schema }) as unknown as DbOrTx;
  org = (await pg.query<{ id: string }>("INSERT INTO orgs (name, type) VALUES ('Firm', 'pms') RETURNING id")).rows[0].id;
  await pg.query("INSERT INTO memberships (user_id, org_id) VALUES ($1, $2)", [user, org]);
  const rows = (await pg.query<{ id: string; name: string }>(`INSERT INTO instruments (type, name, isin, industry) VALUES
    ('equity_listed', 'Alpha Bank', 'INE000A00001', NULL), ('equity_listed', 'Beta Tech', 'INE000B00001', NULL),
    ('mf', 'Big Large Cap Fund', 'INF000F00001', 'Equity Scheme - Large Cap Fund'),
    ('etf', 'Shiny Gold ETF', 'INF000G00001', 'Other Scheme - Gold ETF'),
    ('mf', 'Disclosed Fund', 'INF000D00001', 'Equity Scheme - Flexi Cap Fund') RETURNING id, name`)).rows;
  for (const row of rows) ids[row.name] = row.id;
  await pg.query("INSERT INTO instrument_constituents (parent_instrument_id, child_instrument_id, weight_pct, as_of, source) VALUES ($1, $2, 95, '2026-10-31', 'amc_disclosure')", [ids["Disclosed Fund"], ids["Alpha Bank"]]);
  const client = (await pg.query<{ id: string }>("INSERT INTO clients (org_id, name) VALUES ($1, 'C') RETURNING id", [org])).rows[0].id;
  const portfolio = (await pg.query<{ id: string }>("INSERT INTO portfolios (org_id, client_id, name, source, as_of) VALUES ($1, $2, 'P', 'broker_csv', '2026-12-01') RETURNING id", [org, client])).rows[0].id;
  for (const name of ["Big Large Cap Fund", "Shiny Gold ETF", "Disclosed Fund"]) {
    await pg.query("INSERT INTO holdings (org_id, portfolio_id, instrument_id, value_inr, as_of) VALUES ($1, $2, $3, 1000, '2026-12-01')", [org, portfolio, ids[name]]);
  }
}, 60_000);

const load = () => asUser(pg, user, (client) => loadPortfolioData(drizzle(client, { schema }) as unknown as DbOrTx, org, false));

describe("estimated look-through in the database", () => {
  it("maps a newly imported fund at once, even before any index is synced", async () => {
    await refreshEstimates({ instrumentIds: [ids["Big Large Cap Fund"], ids["Shiny Gold ETF"], ids["Disclosed Fund"]] }, db);
    const data = await load();
    const lines = data.expand(data.valued);
    expect(lines.some((line) => line.name.startsWith("Not broken down"))).toBe(false);
    expect(lines.reduce((sum, line) => sum + line.valueInr, 0)).toBeCloseTo(3000, 6);
    expect(lines.map((line) => [line.name, Math.round(line.valueInr)]).sort()).toEqual([
      ["Alpha Bank", 950], ["Cash and other assets (Disclosed Fund)", 50], ["Gold", 1000], ["Indian equity (not broken down)", 1000],
    ]);
  });

  it("switches to the index once its constituents exist and keeps the real disclosure", async () => {
    const nodes = await ensureNodes(db);
    await writeIndexNode(db, nodes.get("index:nifty100")!, "2026-12-04", [
      { instrumentId: ids["Alpha Bank"], weightPct: 60 }, { instrumentId: ids["Beta Tech"], weightPct: 40 },
    ]);
    expect(await refreshEstimates({}, db)).toEqual({ estimated: 2 });
    const data = await load();
    const lines = data.expand(data.valued);
    expect(lines.reduce((sum, line) => sum + line.valueInr, 0)).toBeCloseTo(3000, 6);
    const alpha = lines.find((line) => line.name === "Alpha Bank")!;
    expect(Math.round(alpha.valueInr)).toBe(1550);
    expect(alpha.paths.sort()).toEqual(["Big Large Cap Fund > NIFTY 100 index (estimated weights)", "Disclosed Fund"]);
    expect(data.estimatedFunds(data.valued).map((item) => [item.name, item.basis])).toEqual([["Big Large Cap Fund", "NIFTY 100"], ["Shiny Gold ETF", "Gold"]]);
  });

  it("never offers index or asset class nodes when mapping a holding", async () => {
    const mapped = await asUser(pg, user, (client) => mapRows(drizzle(client, { schema }) as unknown as DbOrTx, org, [
      { line: 2, client: "", symbol: "Gold", quantity: null, avgCost: null, valueInr: 1, acquiredOn: null },
      { line: 3, client: "", symbol: "NIFTY 100 index (estimated weights)", quantity: null, avgCost: null, valueInr: 1, acquiredOn: null },
    ]));
    expect(mapped.map((row) => row.instrument)).toEqual([null, null]);
  });
});
