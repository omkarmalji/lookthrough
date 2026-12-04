import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { estimatePlan, resolveIndex, type EstimatePart } from "@/lib/engine/estimate";
import { latestConstituents, lookThrough } from "@/lib/engine/lookthrough";
import { indexWeights, parseIndexList, parseMarketCaps } from "@/lib/jobs/sync-indices";
import type { InstrumentLite } from "@/lib/engine/types";

const target = (part: EstimatePart) => "index" in part ? part.index : `bucket:${part.bucket}`;
const plan = (name: string, type: string, category: string | null = null, benchmark: string | null = null) =>
  estimatePlan({ name, type, category, benchmark }).parts.map((part) => [target(part), part.weightPct]);

describe("estimated look-through plans", () => {
  it("covers every kind of fund in a real statement", () => {
    expect(plan("Parag Parikh Flexi Cap Fund - Regular Plan - Growth", "mf", "Equity Scheme - Flexi Cap Fund")).toEqual([["nifty500", 100]]);
    expect(plan("Canara Robeco Large Cap Fund - Regular Plan - GROWTH OPTION", "mf", "Equity Scheme - Large Cap Fund")).toEqual([["nifty100", 100]]);
    expect(plan("HDFC Large & Mid Cap Fund - Regular Plan - Growth Option", "mf", "Equity Scheme - Large & Mid Cap Fund")).toEqual([["largemidcap250", 100]]);
    expect(plan("Nippon India Growth Mid Cap Fund - Growth", "mf", "Equity Scheme - Mid Cap Fund")).toEqual([["midcap150", 100]]);
    expect(plan("HDFC NIFTY Private Bank ETF", "etf", "Other Scheme - Other ETFs", "Nifty Private Bank")).toEqual([["privatebank", 100]]);
    expect(plan("ICICI Prudential Nifty Next 50 Index Fund - Direct Plan - Growth", "mf", "Index Funds - Equity Funds")).toEqual([["niftynext50", 100]]);
    expect(plan("DSP Nifty 50 Equal Weight ETF", "etf", "Other Scheme - Other ETFs")).toEqual([["nifty50eq", 100]]);
    expect(plan("ICICI Prudential Nifty Metal ETF", "etf")).toEqual([["metal", 100]]);
    expect(plan("Motilal Oswal Nifty India Defence ETF", "etf")).toEqual([["defence", 100]]);
    expect(plan("CPSE ETF", "etf")).toEqual([["cpse", 100]]);
    expect(plan("Nippon India ETF Gold BeES", "etf", "Other Scheme - Gold ETF")).toEqual([["bucket:gold", 100]]);
    expect(plan("Aditya Birla Sun Life Silver ETF", "etf")).toEqual([["bucket:silver", 100]]);
    expect(plan("Nippon India ETF Nifty 1D Rate Liquid BeES", "etf")).toEqual([["bucket:cash", 100]]);
    expect(plan("Aditya Birla Sun Life Money Market Fund - Growth", "mf", "Debt Scheme - Money Market Fund")).toEqual([["bucket:cash", 100]]);
    expect(plan("LIC MF Nifty 8-13 yr G-Sec ETF", "etf")).toEqual([["bucket:gsec", 100]]);
    expect(plan("HDFC Floating Interest Rates Fund - Growth", "mf", "Debt Scheme - Floater Fund")).toEqual([["bucket:debt", 100]]);
    expect(plan("Motilal Oswal Nasdaq 100 ETF", "etf")).toEqual([["bucket:international", 100]]);
    expect(plan("Mirae Asset Hang Seng TECH ETF", "etf")).toEqual([["bucket:international", 100]]);
    expect(plan("Kotak US Specific Equity Passive FOF - Growth", "mf", "Other Scheme - FoF Overseas")).toEqual([["bucket:international", 100]]);
    expect(plan("ICICI Prudential Balanced Advantage Fund", "mf", "Hybrid Scheme - Dynamic Asset Allocation or Balanced Advantage")).toEqual([["nifty500", 60], ["bucket:debt", 40]]);
    expect(plan("Kotak Arbitrage Fund", "mf", "Hybrid Scheme - Arbitrage Fund")).toEqual([["bucket:cash", 100]]);
    expect(plan("Strategy A", "pms_strategy")).toEqual([["nifty500", 100]]);
    expect(plan("Real estate fund III", "aif")).toEqual([["bucket:alternatives", 100]]);
    expect(plan("Some new fund", "mf")).toEqual([["nifty500", 100]]);
  });

  it("states its basis honestly", () => {
    expect(estimatePlan({ name: "HDFC NIFTY Private Bank ETF", type: "etf" }).basis).toBe("Tracks NIFTY Private Bank");
    expect(estimatePlan({ name: "Parag Parikh Flexi Cap Fund", type: "mf", category: "Equity Scheme - Flexi Cap Fund" }).basis).toBe("Estimated from category benchmark NIFTY 500");
  });

  it("does not read MSCI India or a plain word as a foreign or sector fund", () => {
    expect(resolveIndex("Mirae Asset MSCI India ETF")).toBe("nifty100");
    expect(plan("Mirae Asset MSCI India ETF", "etf")).toEqual([["nifty100", 100]]);
  });
});

describe("index weights from NSE files", () => {
  const dir = path.resolve(__dirname, "../fixtures/nse");
  const members = parseIndexList(fs.readFileSync(path.join(dir, "ind_nifty_privatebanklist.csv"), "utf8"));
  const caps = parseMarketCaps(fs.readFileSync(path.join(dir, "mcap-privatebank.csv"), "utf8"));

  it("weights constituents by market cap and keeps their industry", () => {
    expect(members).toHaveLength(10);
    expect(members[0]).toEqual({ isin: "INE238A01034", symbol: "AXISBANK", industry: "Financial Services" });
    const weights = indexWeights(members, caps, false);
    expect(weights.reduce((sum, row) => sum + row.weightPct, 0)).toBeCloseTo(100, 6);
    const hdfc = weights.find((row) => row.isin === "INE040A01034")!;
    expect(hdfc.weightPct).toBeGreaterThan(weights.find((row) => row.isin === "INE238A01034")!.weightPct);
  });

  it("uses equal weights when asked and drops nothing", () => {
    expect(indexWeights(members, new Map(), true).map((row) => row.weightPct)).toEqual(Array(10).fill(10));
    expect(indexWeights(members, new Map(), false)).toEqual([]);
  });
});

describe("precedence and labels", () => {
  const instruments = new Map<string, InstrumentLite>([
    ["fund", { id: "fund", name: "Fund", type: "mf", sector: null, industry: null }],
    ["a", { id: "a", name: "A", type: "equity_listed", sector: "Banks", industry: null }],
    ["b", { id: "b", name: "B", type: "equity_listed", sector: "IT", industry: null }],
  ]);

  it("keeps a real disclosure over a newer estimate", () => {
    const chosen = latestConstituents([
      { parentId: "fund", childId: "a", weightPct: 90, asOf: "2026-10-31" },
      { parentId: "fund", childId: "b", weightPct: 100, asOf: "2026-12-04", estimated: true },
    ]);
    expect(chosen.get("fund")!.map((row) => row.childId)).toEqual(["a"]);
  });

  it("names leftover weight as cash and other assets, not unmapped", () => {
    const lines = lookThrough([{ holdingId: "h", instrumentId: "fund", valueInr: 1000 }],
      latestConstituents([{ parentId: "fund", childId: "a", weightPct: 90, asOf: "2026-10-31" }]), instruments);
    expect(lines.map((line) => [line.name, line.valueInr, line.residual ?? false])).toEqual([["A", 900, false], ["Cash and other assets (Fund)", 100, true]]);
  });
});
