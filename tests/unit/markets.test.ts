import { describe, expect, it } from "vitest";
import { marketTile, sparkPath, uniqueByTitle } from "@/lib/engine/markets";

const meta = { code: "X", name: "X", short: "X", unit: "Index", group: "indices" };

describe("market tiles", () => {
  it("computes day, month and year changes from the latest close", () => {
    const tile = marketTile(meta, [
      { date: "2025-12-01", value: 50 }, { date: "2026-11-01", value: 90 }, { date: "2026-12-02", value: 98 }, { date: "2026-12-03", value: 100 },
    ])!;
    expect(tile.latest.value).toBe(100);
    expect(tile.day?.pct).toBeCloseTo(2.04, 1);
    expect(tile.month?.since).toBe("2026-11-01");
    expect(tile.year?.pct).toBeCloseTo(100);
  });

  it("finds the last step of a policy rate", () => {
    const tile = marketTile({ ...meta, unit: "%" }, [
      { date: "2026-09-16", value: 3.75 }, { date: "2026-09-17", value: 4 }, { date: "2026-12-03", value: 4 },
    ])!;
    expect(tile.lastStep).toEqual({ date: "2026-09-17", change: 0.25 });
  });

  it("returns nothing without data and draws a sparkline in the box", () => {
    expect(marketTile(meta, [])).toBeNull();
    expect(sparkPath([1, 2, 3], 100, 20).split(" ")).toHaveLength(3);
    expect(sparkPath([1], 100, 20)).toBe("");
  });

  it("drops repeated headlines", () => {
    expect(uniqueByTitle([{ title: "Fed holds" }, { title: "Fed holds!" }, { title: "Oil rises" }])).toHaveLength(2);
  });
});
