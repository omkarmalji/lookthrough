import { describe, expect, it } from "vitest";
import { investmentKind, investmentTypes, parseHoldingsCsv, templateColumns } from "@/lib/imports/csv";
import { holdingsAiInstructions, holdingsExampleCsv, holdingsTemplateCsv } from "@/lib/imports/template";
import { BANNED_PATTERNS } from "@/lib/compliance/banned-patterns";
import { parseConstituents } from "@/lib/imports/constituents";

describe("holdings input", () => {
  it("reads generic rows with distinct client names and computes their market value", () => {
    const result = parseHoldingsCsv("client_name,symbol_or_isin,quantity,avg_cost,last_price,acquired_on\nAlpha,INFY,10,100,150,2025-04-01\nBeta,HDFCBANK,20,100,120,\n");
    expect(result.errors).toEqual([]);
    expect(result.rows.map(({ client, valueInr }) => [client, valueInr])).toEqual([["Alpha", 1500], ["Beta", 2400]]);
  });

  it("recognizes Zerodha and Groww exports, and reports malformed rows", () => {
    const zerodha = parseHoldingsCsv("Instrument,Qty. Available,Avg. Price,LTP\nHDFCBANK,5,100,155\n");
    expect(zerodha).toMatchObject({ source: "Zerodha", errors: [], rows: [{ valueInr: 775 }] });
    const groww = parseHoldingsCsv("Stock Name,ISIN,Quantity,Average Buy Price,Current Value\nSample,INF000000001,5,100,775\nInvalid,,,,\n");
    expect(groww.source).toBe("Groww");
    expect(groww.rows).toHaveLength(1);
    expect(groww.errors).toHaveLength(1);
  });

  const head = "Account,Investment,Investment type,Current value (INR),Amount invested (INR),Units,Owner,Sector,Notes,Statement date";

  it("reads the PMS holdings template unchanged, with total cost converted to per unit cost", () => {
    const result = parseHoldingsCsv(`﻿${head}\n"Demat, joint",HDFC Bank Ltd,Stock,"1,60,000.50",150000,100,Asha,Banks,From NSDL,2026-01-31\nDemat,Liquid fund,Debt fund,50000,,,,,,\nBank,Savings,Cash,₹ 20000,,,,,,2026-01-30\n`);
    expect(result.errors).toEqual([]);
    expect(result.source).toBe("Template");
    expect(result.rows[0]).toMatchObject({ account: "Demat, joint", label: "HDFC Bank Ltd", symbol: "HDFC Bank Ltd", kind: "equity_listed", valueInr: 160000.5, quantity: 100, avgCost: 1500, asOf: "2026-01-31", sector: "Banks", client: "" });
    expect(result.rows[1]).toMatchObject({ kind: "mf", quantity: null, avgCost: null, asOf: undefined });
    expect(result.rows[2]).toMatchObject({ kind: "cash", valueInr: 20000 });
  });

  it("uses the optional ISIN and client columns", () => {
    const result = parseHoldingsCsv(`${head},ISIN or symbol,Client\nDemat,HDFC Bank Ltd,Stock,1000,,10,,,,,INE040A01034,Alpha\n`);
    expect(result.rows[0]).toMatchObject({ symbol: "INE040A01034", label: "HDFC Bank Ltd", client: "Alpha" });
  });

  it("keeps rupees primary for foreign currency holdings", () => {
    const fxHead = `${head},ISIN or symbol,Client,Currency,Current value (currency),FX rate (INR)`;
    const result = parseHoldingsCsv(`${fxHead}
Paasa,Vanguard S&P 500 ETF,US stock / ETF,,,5.5,,,,,VOO,,USD,3537.82,88
Paasa,US dollar cash,Cash,"1,12,568.72",,,,,,,,,usd,1279.19,88
Paasa,Bad rate,Cash,1000,,,,,,,,,USD,10,
Paasa,Mismatch,Cash,5000,,,,,,,,,USD,10,88
Demat,Rupee fund,Equity fund,100,,,,,,,,,,10,
`);
    expect(result.rows.map((row) => [row.label, row.valueInr, row.currency, row.currencyValue, row.fxRate])).toEqual([
      ["Vanguard S&P 500 ETF", 311328.16, "USD", 3537.82, 88],
      ["US dollar cash", 112568.72, "USD", 1279.19, 88],
    ]);
    expect(result.errors).toEqual([
      expect.stringMatching(/^Row 4: a USD holding needs/),
      expect.stringMatching(/^Row 5: Current value \(INR\) 5000 is not 10 USD at 88, which is 880/),
      expect.stringMatching(/^Row 6: leave Current value \(currency\)/),
    ]);
  });

  it("rejects sample rows, unknown types, bad dates, abbreviations, repeats and unknown columns", () => {
    const rows = [
      "Demat,SAMPLE Equity fund,Equity fund,100,,,,,,",
      "Demat,Fund A,Crypto,100,,,,,,",
      "Demat,Fund B,Equity fund,100,,,,,,31-01-2026",
      "Demat,Fund C,Equity fund,1.2L,,,,,,",
      "Demat,Fund D,Equity fund,100,,,,,,2999-01-01",
      "Demat,Fund E,Equity fund,100,,0,,,,",
      "Demat,Fund F,Equity fund,100,,,,,,",
      "Demat,fund f,Equity fund,200,,,,,,",
    ];
    const result = parseHoldingsCsv(`${head}\n${rows.join("\n")}\n`);
    expect(result.rows.map((row) => row.label)).toEqual(["Fund F"]);
    expect(result.errors.map((error) => error.slice(0, 6))).toEqual(["Row 2:", "Row 3:", "Row 4:", "Row 5:", "Row 6:", "Row 7:", "Row 9:"]);
    expect(parseHoldingsCsv(`${head},Broker\nDemat,Fund,Equity fund,1,,,,,,,x\n`).errors[0]).toMatch(/Unknown columns: broker/);
  });

  it("maps every template investment type to an instrument kind", () => {
    expect(Object.fromEntries(investmentTypes.map(([label]) => [label, investmentKind(label)]))).toEqual({
      "Stock": "equity_listed", "Equity ETF": "etf", "Equity fund": "mf", "International ETF": "etf", "International fund": "mf",
      "US stock / ETF": "other", "Gold ETF": "etf", "Gold fund": "mf", "Sovereign Gold Bond": "bond", "Silver ETF": "etf",
      "Debt ETF": "etf", "Debt fund": "mf", "Bond / NCD": "bond", "REIT / InvIT": "other", "Structured product": "other",
      "Unlisted shares": "unlisted_equity", "Cash": "cash", "PMS strategy": "pms_strategy", "AIF": "aif",
    });
    expect(investmentKind("mutual fund")).toBe("mf");
    expect(investmentKind("Crypto")).toBeNull();
  });

  it("ships a template whose example rows must be replaced and whose instructions stay neutral", () => {
    expect(holdingsTemplateCsv.trim().split(",")).toEqual([...templateColumns]);
    const example = parseHoldingsCsv(holdingsExampleCsv);
    expect(example.source).toBe("Template");
    expect(example.rows).toEqual([]);
    expect(example.errors.every((error) => /sample investment/.test(error))).toBe(true);
    for (const text of [holdingsTemplateCsv, holdingsExampleCsv, holdingsAiInstructions]) {
      expect(text).not.toMatch(/[–—]/);
      expect(BANNED_PATTERNS.filter(({ re }) => re.test(text)).map(({ term }) => term)).toEqual([]);
    }
  });

  it("still requires a quantity for broker files", () => {
    const result = parseHoldingsCsv("client_name,symbol_or_isin,quantity,avg_cost,last_price,value_inr\nAlpha,INFY,,,,1000\n");
    expect(result.rows).toEqual([]);
    expect(result.errors).toHaveLength(1);
  });

  it("rejects weights over 100% and leaves uncovered weight available to the engine", () => {
    expect(parseConstituents("HDFCBANK,65\nINFY,48").success).toBe(false);
    expect(parseConstituents("HDFCBANK,35\nINFY,48")).toMatchObject({ success: true, data: [{ weight_pct: 35 }, { weight_pct: 48 }] });
  });
});
