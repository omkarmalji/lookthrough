import { describe, expect, it } from "vitest";
import type { ExposureSummary } from "@/lib/engine/exposure";
import { buildFlow, sourceBreakdown } from "@/lib/engine/flow";

const company = (name: string, sector: string, sources: [string, number][]) => {
  const valueInr = sources.reduce((sum, [, v]) => sum + v, 0);
  return { instrumentId: name, name, sector, valueInr, pct: valueInr, sources: sources.map(([via, v]) => ({ via, valueInr: v, pct: v })) };
};

const summary = {
  totalInr: 100,
  companies: [
    company("HDFC Bank", "Financial Services", [["Direct", 10], ["Fund A > NIFTY 500 index (estimated weights)", 3], ["Fund B", 2], ["Fund C", 0.01]]),
    company("Infosys", "IT", [["Direct", 5], ["Fund A > NIFTY 500 index (estimated weights)", 1]]),
    company("TCS", "IT", [["Fund D", 4]]),
  ],
  unmapped: [{ parentId: "x", name: "Not broken down (Fund E)", valueInr: 5, pct: 5 }],
  sectors: [], industries: [], factors: [],
} as unknown as ExposureSummary;

describe("look-through flow", () => {
  it("pools small holdings and targets and keeps every rupee", () => {
    const flow = buildFlow(summary, "sector", { left: 2, right: 1 });
    expect(flow.holdings).toEqual(["Direct shares", "Fund E", "Other holdings (4)"]);
    expect(flow.hiddenHoldings).toBe(4);
    const total = flow.links.reduce((sum, link) => sum + link.value, 0);
    expect(total).toBeCloseTo(30.01);
    expect(new Set(flow.links.map((link) => link.target))).toEqual(new Set(["Financial Services", "Other sectors", "Not disclosed"]));
  });

  it("can target companies instead of sectors", () => {
    const flow = buildFlow(summary, "company");
    expect(flow.links.some((link) => link.target === "TCS")).toBe(true);
    expect(flow.hiddenHoldings).toBe(0);
  });
});

describe("source breakdown", () => {
  it("splits direct from fund exposure and hides dust", () => {
    const parts = sourceBreakdown(summary.companies[0]);
    expect(parts.directPct).toBe(10);
    expect(parts.fundCount).toBe(3);
    expect(parts.fundsPct).toBeCloseTo(5.01);
    expect(parts.shown.map((fund) => fund.name)).toEqual(["Fund A", "Fund B"]);
    expect(parts.shown[0].estimated).toBe(true);
    expect(parts.hidden).toBe(1);
  });
});
