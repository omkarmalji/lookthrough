import { expect, it } from "vitest";
import { closeInInr, type FxRates } from "@/lib/prices/fx";

const close = { date: "2026-12-14", close: 10 };
const fx: FxRates = {
  usdInr: [
    { date: "2026-12-15", value: 100 },
    { date: "2026-12-11", value: 85 },
    { date: "2026-12-10", value: 82 },
  ],
  eurUsd: [
    { date: "2026-12-15", value: 2 },
    { date: "2026-12-14", value: 1.2 },
  ],
};

it("keeps INR closes without FX observations", () => {
  expect(closeInInr(close, "INR", { usdInr: [], eurUsd: [] })).toBe(10);
});

it("converts using the latest USD rate on or before the close", () => {
  expect(closeInInr(close, "USD", fx)).toBe(850);
});

it("converts EUR through USD using each series as of the close", () => {
  expect(closeInInr(close, "EUR", fx)).toBeCloseTo(1020);
});

it("accepts a rate exactly seven days before the close and skips older or missing rates", () => {
  const rate = { date: "2026-12-07", value: 85 };
  expect(closeInInr(close, "USD", { ...fx, usdInr: [rate] })).toBe(850);
  expect(closeInInr(close, "USD", { ...fx, usdInr: [{ ...rate, date: "2026-12-06" }] })).toBeNull();
  expect(closeInInr(close, "USD", { ...fx, usdInr: [{ date: "2026-12-15", value: 85 }] })).toBeNull();
  expect(closeInInr(close, "EUR", { ...fx, eurUsd: [] })).toBeNull();
  expect(closeInInr(close, "EUR", { ...fx, usdInr: [] })).toBeNull();
});
