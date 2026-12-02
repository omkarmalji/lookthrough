import { expect, it } from "vitest";
import { casImportRows } from "@/lib/imports/cas";
import fixture from "../fixtures/cas-sample.json";

it("keeps CAS identifiers in ISIN, AMFI, name order and maps statement values", () => {
  const result = casImportRows(fixture);
  expect(result?.reviewWarning).toBe(false);
  expect(result?.rows).toHaveLength(3);
  expect(result?.rows[0]).toMatchObject({
    keys: ["INF000000001", "100000", "Sample Flexi Cap Growth"],
    quantity: 22.25, valueInr: 5050.25, avgCost: 210.50, asOf: "2025-03-31",
  });
  expect(result?.rows[2].keys).toEqual(["100001", "Sample Code Only Fund"]);
});

it("flags skipped positions with invalid values", () => {
  const result = casImportRows({ ...fixture, rows: [{ ...fixture.rows[0], quantity: "0" }] });
  expect(result).toEqual({ rows: [], reviewWarning: true });
});
