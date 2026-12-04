import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@/lib/db/schema";
import type { DbOrTx, Tx } from "@/lib/db/client";
import { ensurePrivate, privateInstrumentKey, writeHoldings } from "@/lib/db/queries/imports";
import { mapTemplateRows } from "@/lib/imports/mapping";
import { parseHoldingsCsv } from "@/lib/imports/csv";
import { asUser, createTestDb } from "../helpers/pglite";

const user = "00000000-0000-0000-0000-0000000000c1";
let db: PGlite;
let org: string;

beforeAll(async () => {
  db = await createTestDb();
  org = (await db.query<{ id: string }>("INSERT INTO orgs (name, type) VALUES ('Firm', 'pms') RETURNING id")).rows[0].id;
  const other = (await db.query<{ id: string }>("INSERT INTO orgs (name, type) VALUES ('Other', 'pms') RETURNING id")).rows[0].id;
  await db.query("INSERT INTO memberships (user_id, org_id) VALUES ($1, $2)", [user, org]);
  await db.query(`INSERT INTO instruments (type, name, isin, nse_symbol) VALUES
    ('equity_listed', 'HDFC Bank Ltd.', 'INE040A01034', 'HDFCBANK'),
    ('equity_listed', 'Infosys Ltd.', 'INE009A01021', 'INFY'),
    ('mf', 'Parag Parikh Flexi Cap Fund Direct Growth', NULL, NULL)`);
  await db.query("INSERT INTO instruments (type, name, owner_org_id) VALUES ('cash', 'Savings account', $1), ('pms_strategy', 'Secret PMS', $2)", [org, other]);
}, 60_000);

describe("template instrument mapping", () => {
  it("matches exactly, suggests listed names for review, and keeps other kinds private", async () => {
    const head = "Account,Investment,Investment type,Current value (INR),Amount invested (INR),Units,Owner,Sector,Notes,Statement date,ISIN or symbol";
    const { rows, errors } = parseHoldingsCsv([
      head,
      "Demat,Anything,Stock,100,,1,,,,,INE009A01021",
      "Demat,HDFC BANK LTD,Stock,100,,1,,,,,",
      "Demat,Parag Parikh Flexi Cap Fund - Direct Plan - Growth,Equity fund,100,,,,,,,",
      "Demat,Tiny Microcap Industries,Stock,100,,1,,,,,",
      "Bank,Savings account,Cash,100,,,,,,,",
      "PMS,Secret PMS,PMS strategy,100,,,,,,,",
    ].join("\n"));
    expect(errors).toEqual([]);
    const foreign = parseHoldingsCsv(`${head},Client,Currency,Current value (currency),FX rate (INR)\nPaasa,iShares Core EURO STOXX 50,International ETF,,,2,,,,,,,USD,100,88\n`);
    expect(foreign.errors).toEqual([]);
    const [paasa] = await asUser(db, user, async (client) => mapTemplateRows(drizzle(client, { schema }) as unknown as DbOrTx, org, foreign.rows));
    expect([paasa.instrument, paasa.suggested ?? false, paasa.private]).toEqual([null, false, true]);
    const mapped = await asUser(db, user, async (client) => mapTemplateRows(drizzle(client, { schema }) as unknown as DbOrTx, org, rows));
    const view = mapped.map((row) => [row.label, row.instrument?.name ?? null, row.suggested ?? false, row.private ?? false]);
    expect(view).toEqual([
      ["Anything", "Infosys Ltd.", false, false],
      ["HDFC BANK LTD", "HDFC Bank Ltd.", true, false],
      ["Parag Parikh Flexi Cap Fund - Direct Plan - Growth", "Parag Parikh Flexi Cap Fund Direct Growth", true, false],
      ["Tiny Microcap Industries", null, false, false],
      ["Savings account", "Savings account", false, false],
      // Another workspace's private instrument is invisible, so this becomes a new private instrument.
      ["Secret PMS", null, false, true],
    ]);
  });

  it("replaces only the accounts in the file and keeps statement dates", async () => {
    const [hdfc, cash] = (await db.query<{ id: string }>("SELECT id FROM instruments WHERE name IN ('HDFC Bank Ltd.', 'Savings account') ORDER BY name")).rows.map((row) => row.id);
    const scope = { user: { id: user }, org: { id: org, type: "pms" } };
    const head = "Account,Investment,Investment type,Current value (INR),Amount invested (INR),Units,Owner,Sector,Notes,Statement date,ISIN or symbol,Client";
    const write = (lines: string[], ids: string[]) => asUser(db, user, async (client) => {
      const { rows } = parseHoldingsCsv([head, ...lines].join("\n"));
      return writeHoldings(drizzle(client, { schema }) as unknown as Tx, scope, "Template", rows.map((row, i) => ({ ...row, instrumentId: ids[i] })));
    });
    expect(await write(["Demat,HDFC Bank,Stock,1000,800,10,,,,2026-01-31,,Asha", "Bank,Savings account,Cash,500,,,,,,2026-01-30,,Asha"], [hdfc, cash])).toBe(true);
    expect(await write(["Demat,HDFC Bank,Stock,1200,800,10,,,,2026-02-28,,Asha"], [hdfc])).toBe(true);
    const held = await db.query<{ name: string; value_inr: string; avg_cost: string | null; as_of: string; pf_as_of: string }>(`
      SELECT p.name, h.value_inr::text, h.avg_cost::text, h.as_of::text, p.as_of::text AS pf_as_of
      FROM holdings h JOIN portfolios p ON p.id = h.portfolio_id JOIN clients c ON c.id = p.client_id
      WHERE c.name = 'Asha' AND c.org_id = $1 ORDER BY p.name`, [org]);
    expect(held.rows.map((row) => [row.name, Number(row.value_inr), row.avg_cost === null ? null : Number(row.avg_cost), row.as_of, row.pf_as_of])).toEqual([
      ["Bank", 500, null, "2026-01-30", "2026-01-30"],
      ["Demat", 1200, 80, "2026-02-28", "2026-02-28"],
    ]);
  });

  it("finds or creates private instruments once per name and kind", async () => {
    // Default PGlite role stands in for the raw connection (table owner).
    const tx = drizzle(db, { schema }) as unknown as Tx;
    const first = await tx.transaction((t) => ensurePrivate(t as Tx, org, [
      { name: "Strategy A", kind: "pms_strategy", sector: "Diversified" }, { name: "Savings account", kind: "cash" }, { name: "Strategy A", kind: "aif" },
    ]));
    const again = await tx.transaction((t) => ensurePrivate(t as Tx, org, [{ name: "strategy a ", kind: "pms_strategy" }]));
    expect(first.size).toBe(3);
    expect(again.get(privateInstrumentKey("Strategy A", "pms_strategy"))).toBe(first.get(privateInstrumentKey("strategy a", "pms_strategy")));
    expect(first.get(privateInstrumentKey("Strategy A", "aif"))).not.toBe(first.get(privateInstrumentKey("Strategy A", "pms_strategy")));
    const stored = await db.query<{ name: string; type: string; owner_org_id: string; sector: string | null }>(
      "SELECT name, type, owner_org_id, sector FROM instruments WHERE owner_org_id = $1 ORDER BY name, type", [org]);
    expect(stored.rows).toEqual([
      { name: "Savings account", type: "cash", owner_org_id: org, sector: null },
      { name: "Strategy A", type: "pms_strategy", owner_org_id: org, sector: "Diversified" },
      { name: "Strategy A", type: "aif", owner_org_id: org, sector: null },
    ]);
  });
});
