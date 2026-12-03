import { describe, expect, it } from "vitest";
import { parseHoldingsCsv } from "@/lib/imports/csv";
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

  it("rejects weights over 100% and leaves uncovered weight available to the engine", () => {
    expect(parseConstituents("HDFCBANK,65\nINFY,48").success).toBe(false);
    expect(parseConstituents("HDFCBANK,35\nINFY,48")).toMatchObject({ success: true, data: [{ weight_pct: 35 }, { weight_pct: 48 }] });
  });
});
