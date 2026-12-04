import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db/client";
import { loadPortfolioData } from "@/lib/db/queries/portfolio";
import { mergeMaster, parseAmfiSchemes, parseNseEquities, parseNseEtfs } from "@/lib/imports/master";
import { asUser, createTestDb } from "../helpers/pglite";

describe("instrument master lists", () => {
  const equities = parseNseEquities("SYMBOL,NAME OF COMPANY, SERIES, DATE OF LISTING, PAID UP VALUE, MARKET LOT, ISIN NUMBER, FACE VALUE\nFORCEMOT,Force Motors Limited,EQ,01-JAN-2000,10,1,INE451A01017,10\nBAD,No isin,EQ,,,,,\n");
  const etfs = parseNseEtfs("Symbol,Underlying Asset,SecurityName,DateofListing,MarketLot,ISINNumber,FaceValue,ETF Underlying,Underlying Key\nHDFCPVTBAN,Nifty Private Bank,HDFCAMC - HDFCPVTBAN,05-Jan-23,1,INF179KC1981,10,EQUITY,x\nNIFTYBEES,Nifty 50,NIPINDETFNIFTYBEES,08-Jan-02,1,INF204KB14I2,1,EQUITY,Nifty 50\n");
  const schemes = parseAmfiSchemes([
    "Scheme Code;ISIN Div Payout/ ISIN Growth;ISIN Div Reinvestment;Scheme Name;Net Asset Value;Date",
    "",
    "Open Ended Schemes(Equity Scheme - Flexi Cap Fund)",
    "HDFC Mutual Fund",
    "118955;INF179K01UT0;-;HDFC Flexi Cap Fund;Direct Plan;Growth Option;2430.899;03-Dec-2026",
    "118954;-;INF179K01VM3;HDFC Flexi Cap Fund;Direct Plan;IDCW Option;98.291;03-Dec-2026",
    "150000;INF179KC1981;-;HDFC Nifty Private Bank ETF;27.1;03-Dec-2026",
  ].join("\n"));

  it("parses NSE equities, ETFs and AMFI schemes by ISIN", () => {
    expect(equities).toEqual([{ isin: "INE451A01017", name: "Force Motors Limited", type: "equity_listed", nseSymbol: "FORCEMOT", amfiCode: null }]);
    expect(schemes.map((row) => [row.isin, row.name, row.amfiCode])).toEqual([
      ["INF179K01UT0", "HDFC Flexi Cap Fund - Direct Plan - Growth Option", "118955"],
      ["INF179K01VM3", "HDFC Flexi Cap Fund - Direct Plan - IDCW Option", "118954"],
      ["INF179KC1981", "HDFC Nifty Private Bank ETF", "150000"],
    ]);
  });

  it("keeps one row per ISIN and gives listed ETFs their AMFI names", () => {
    const merged = mergeMaster(equities, etfs, schemes);
    expect(merged).toHaveLength(5);
    expect(merged.find((row) => row.isin === "INF179KC1981")).toEqual({ isin: "INF179KC1981", name: "HDFC Nifty Private Bank ETF", type: "etf", nseSymbol: "HDFCPVTBAN", amfiCode: "150000", benchmark: "Nifty Private Bank", industry: "Equity Scheme - Flexi Cap Fund" });
    expect(merged.find((row) => row.isin === "INF204KB14I2")?.type).toBe("etf");
  });
});

describe("portfolio loading with a large master", () => {
  const user = "00000000-0000-0000-0000-0000000000d1";
  let db: PGlite;
  let org: string;
  beforeAll(async () => {
    db = await createTestDb();
    org = (await db.query<{ id: string }>("INSERT INTO orgs (name, type) VALUES ('Firm', 'pms') RETURNING id")).rows[0].id;
    await db.query("INSERT INTO memberships (user_id, org_id) VALUES ($1, $2)", [user, org]);
    const ids = (await db.query<{ id: string; name: string }>(`INSERT INTO instruments (type, name) VALUES
      ('mf', 'Fund'), ('equity_listed', 'Alpha'), ('equity_listed', 'Beta'), ('equity_listed', 'Unrelated') RETURNING id, name`)).rows;
    const id = (name: string) => ids.find((row) => row.name === name)!.id;
    await db.query("INSERT INTO instrument_constituents (parent_instrument_id, child_instrument_id, weight_pct, as_of) VALUES ($1, $2, 60, '2026-01-01'), ($1, $3, 40, '2026-01-01')", [id("Fund"), id("Alpha"), id("Beta")]);
    const client = (await db.query<{ id: string }>("INSERT INTO clients (org_id, name) VALUES ($1, 'C') RETURNING id", [org])).rows[0].id;
    const portfolio = (await db.query<{ id: string }>("INSERT INTO portfolios (org_id, client_id, name, source, as_of) VALUES ($1, $2, 'P', 'manual', '2026-02-01') RETURNING id", [org, client])).rows[0].id;
    await db.query("INSERT INTO holdings (org_id, portfolio_id, instrument_id, value_inr, as_of) VALUES ($1, $2, $3, 1000, '2026-02-01')", [org, portfolio, id("Fund")]);
  }, 60_000);

  it("loads only held instruments and their constituents, and still looks through", async () => {
    const data = await asUser(db, user, (client) => loadPortfolioData(drizzle(client, { schema }) as unknown as DbOrTx, org, false));
    expect([...data.instrumentMap.values()].map((item) => item.name).sort()).toEqual(["Alpha", "Beta", "Fund"]);
    expect(data.expand(data.valued).map((line) => [line.name, line.valueInr]).sort()).toEqual([["Alpha", 600], ["Beta", 400]]);
  });
});
