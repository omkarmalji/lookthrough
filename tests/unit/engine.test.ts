import { describe, expect, it } from "vitest";
import { latestConstituents, lookThrough, describePaths, totalValue } from "@/lib/engine/lookthrough";
import { computeExposure, concentrationFact, tagsByInstrument } from "@/lib/engine/exposure";
import { isMaterial, matchEvent } from "@/lib/engine/matching";
import { findAnalogues, forwardMove, median } from "@/lib/engine/analogues";
import { applyClassifierSeverity, ruleSeverity } from "@/lib/engine/severity";
import type { ConstituentLite, FactorLite, FactorTag, InstrumentLite } from "@/lib/engine/types";

const inst = (id: string, name: string, type: InstrumentLite["type"], sector: string | null = null): InstrumentLite => ({
  id,
  name,
  type,
  sector,
  industry: sector,
});

const instruments = new Map(
  [
    inst("hdfc", "HDFC Bank", "equity_listed", "Financials"),
    inst("ril", "Reliance Industries", "equity_listed", "Energy"),
    inst("infy", "Infosys", "equity_listed", "IT"),
    inst("ppfc", "Parag Parikh Flexi Cap", "mf"),
    inst("pms", "Northstar Quality PMS", "pms_strategy"),
    inst("fof", "Some Fund of Funds", "mf"),
    inst("nodisc", "Fund Without Disclosure", "mf"),
  ].map((i) => [i.id, i]),
);

const constituents: ConstituentLite[] = [
  { parentId: "ppfc", childId: "hdfc", weightPct: 40, asOf: "2026-10-31" },
  { parentId: "ppfc", childId: "infy", weightPct: 30, asOf: "2026-10-31" },
  // older disclosure must be ignored
  { parentId: "ppfc", childId: "ril", weightPct: 90, asOf: "2026-06-30" },
  { parentId: "pms", childId: "hdfc", weightPct: 50, asOf: "2026-10-31" },
  { parentId: "pms", childId: "ril", weightPct: 50, asOf: "2026-10-31" },
  { parentId: "fof", childId: "ppfc", weightPct: 100, asOf: "2026-10-31" },
];
const byParent = latestConstituents(constituents);

describe("look-through", () => {
  it("uses only the latest disclosure per parent", () => {
    expect(byParent.get("ppfc")?.map((c) => c.childId).sort()).toEqual(["hdfc", "infy"]);
  });

  it("splits fund value into companies and a cash and other assets remainder", () => {
    const lines = lookThrough([{ holdingId: "h1", instrumentId: "ppfc", valueInr: 1000 }], byParent, instruments);
    const by = Object.fromEntries(lines.map((l) => [l.name, l.valueInr]));
    expect(by["HDFC Bank"]).toBeCloseTo(400);
    expect(by["Infosys"]).toBeCloseTo(300);
    expect(by["Cash and other assets (Parag Parikh Flexi Cap)"]).toBeCloseTo(300);
    expect(totalValue(lines)).toBeCloseTo(1000);
  });

  it("aggregates the same company across direct, fund and PMS routes", () => {
    const lines = lookThrough(
      [
        { holdingId: "h1", instrumentId: "hdfc", valueInr: 500 },
        { holdingId: "h2", instrumentId: "ppfc", valueInr: 1000 },
        { holdingId: "h3", instrumentId: "pms", valueInr: 200 },
      ],
      byParent,
      instruments,
    );
    const hdfc = lines.find((l) => l.underlyingInstrumentId === "hdfc")!;
    expect(hdfc.valueInr).toBeCloseTo(500 + 400 + 100);
    expect(hdfc.paths).toEqual(["Direct", "Parag Parikh Flexi Cap", "Northstar Quality PMS"]);
    expect(describePaths(hdfc)).toContain("HDFC Bank via Parag Parikh Flexi Cap");
  });

  it("recurses through a fund of funds and records the chain", () => {
    const lines = lookThrough([{ holdingId: "h1", instrumentId: "fof", valueInr: 100 }], byParent, instruments);
    const hdfc = lines.find((l) => l.underlyingInstrumentId === "hdfc")!;
    expect(hdfc.valueInr).toBeCloseTo(40);
    expect(hdfc.paths).toEqual(["Some Fund of Funds > Parag Parikh Flexi Cap"]);
  });

  it("stops at max depth and marks an undisclosed fund as not broken down", () => {
    const lines = lookThrough([{ holdingId: "h1", instrumentId: "nodisc", valueInr: 250 }], byParent, instruments);
    expect(lines).toHaveLength(1);
    expect(lines[0].underlyingInstrumentId).toBeNull();
    expect(lines[0].name).toBe("Not broken down (Fund Without Disclosure)");
    const shallow = lookThrough([{ holdingId: "h1", instrumentId: "fof", valueInr: 100 }], byParent, instruments, 1);
    expect(shallow.every((l) => l.underlyingInstrumentId === null)).toBe(true);
  });

  it("scales down constituent weights that add up to more than 100", () => {
    const over = latestConstituents([
      { parentId: "ppfc", childId: "hdfc", weightPct: 60, asOf: "2026-10-31" },
      { parentId: "ppfc", childId: "infy", weightPct: 60, asOf: "2026-10-31" },
    ]);
    const lines = lookThrough([{ holdingId: "h1", instrumentId: "ppfc", valueInr: 120 }], over, instruments);
    expect(totalValue(lines)).toBeCloseTo(120);
    expect(lines.find((l) => l.name === "HDFC Bank")!.valueInr).toBeCloseTo(60);
  });
});

const factors = new Map<string, FactorLite>([
  ["f_oil", { id: "f_oil", slug: "crude_oil", name: "Crude oil" }],
  ["f_usd", { id: "f_usd", slug: "us_it_demand", name: "US IT demand" }],
]);
const rawTags: FactorTag[] = [
  { instrumentId: "ril", factorId: "f_oil", direction: "mixed", strength: 3, status: "approved" },
  { instrumentId: "hdfc", factorId: "f_oil", direction: "negative", strength: 1, status: "suggested" },
  { instrumentId: "infy", factorId: "f_usd", direction: "positive", strength: 3, status: "approved" },
  { instrumentId: "infy", factorId: "f_oil", direction: "negative", strength: 1, status: "rejected" },
];
const tags = tagsByInstrument(rawTags);

describe("exposure", () => {
  const lines = lookThrough(
    [
      { holdingId: "h1", instrumentId: "hdfc", valueInr: 600 },
      { holdingId: "h2", instrumentId: "ppfc", valueInr: 1000 },
      { holdingId: "h3", instrumentId: "pms", valueInr: 400 },
    ],
    byParent,
    instruments,
  );
  const ex = computeExposure(lines, instruments, tags, factors);

  it("totals and percentages add up", () => {
    expect(ex.totalInr).toBeCloseTo(2000);
    const remainder = ex.sectors.find((s) => s.key === "Cash and other assets")?.pct ?? 0;
    expect(ex.companies.reduce((s, c) => s + c.pct, 0) + ex.unmapped.reduce((s, u) => s + u.pct, 0) + remainder).toBeCloseTo(100);
  });

  it("aggregates factors split by direction and marks unreviewed", () => {
    const oil = ex.factors.find((f) => f.slug === "crude_oil")!;
    // RIL 200 (mixed, approved) + HDFC 600+400+200 = 1200 (negative, suggested). Rejected Infosys tag ignored.
    expect(oil.mixedInr).toBeCloseTo(200);
    expect(oil.negativeInr).toBeCloseTo(1200);
    expect(oil.unreviewedInr).toBeCloseTo(1200);
    expect(oil.totalPct).toBeCloseTo(70);
    const usd = ex.factors.find((f) => f.slug === "us_it_demand")!;
    expect(usd.positiveInr).toBeCloseTo(300);
  });

  it("builds concentration facts with source breakdown", () => {
    const hdfc = ex.companies[0];
    expect(hdfc.name).toBe("HDFC Bank");
    expect(concentrationFact(hdfc)).toBe(
      "HDFC Bank 60.0%: direct 30.0%, Parag Parikh Flexi Cap 20.0%, Northstar Quality PMS 10.0%",
    );
  });

  it("groups by sector including the uncovered remainder", () => {
    expect(ex.sectors.find((s) => s.key === "Financials")!.valueInr).toBeCloseTo(1200);
    expect(ex.sectors.find((s) => s.key === "Cash and other assets")!.valueInr).toBeCloseTo(300);
  });
});

describe("matching and materiality", () => {
  const lines = lookThrough(
    [
      { holdingId: "h2", instrumentId: "ppfc", valueInr: 1000 },
      { holdingId: "h3", instrumentId: "pms", valueInr: 1000 },
    ],
    byParent,
    instruments,
  );

  it("matches directly named companies through look-through", () => {
    const r = matchEvent(
      { id: "e1", type: "corporate_filing", severity: 2, entityInstrumentIds: ["infy"], factors: [] },
      lines,
      tags,
      factors,
      50,
    )!;
    expect(r.matchedVia).toBe("lookthrough");
    expect(r.exposureInr).toBeCloseTo(300);
    expect(r.exposurePct).toBeCloseTo(15);
    expect(r.isMaterial).toBe(false); // reached only through a fund, below the 50% threshold
  });

  it("treats a filing on a directly held company as material", () => {
    const withDirect = lookThrough(
      [{ holdingId: "h1", instrumentId: "hdfc", valueInr: 10 }, { holdingId: "h2", instrumentId: "ppfc", valueInr: 1000 }],
      byParent,
      instruments,
    );
    const r = matchEvent(
      { id: "e1b", type: "corporate_filing", severity: 2, entityInstrumentIds: ["hdfc"], factors: [] },
      withDirect,
      tags,
      factors,
      50,
    )!;
    expect(r.matchedVia).toBe("direct");
    expect(r.isMaterial).toBe(true);
  });

  it("matches through factors and sums each company once", () => {
    const r = matchEvent(
      { id: "e2", type: "macro", severity: 2, entityInstrumentIds: [], factors: [{ factorId: "f_oil", direction: "up", magnitude: 3 }] },
      lines,
      tags,
      factors,
      2,
    )!;
    // HDFC 400 + 500, RIL 500
    expect(r.exposureInr).toBeCloseTo(1400);
    expect(r.matchedVia).toBe("factor");
    expect(r.touched[0].factors?.[0].slug).toBe("crude_oil");
    expect(r.isMaterial).toBe(true);
  });

  it("returns null when nothing is touched", () => {
    expect(
      matchEvent({ id: "e3", type: "news", severity: 1, entityInstrumentIds: ["nope"], factors: [] }, lines, tags, factors, 2),
    ).toBeNull();
  });

  it("materiality rules", () => {
    expect(isMaterial({ exposurePct: 2, thresholdPct: 2, eventType: "news", severity: 2, directHit: false })).toBe(true);
    expect(isMaterial({ exposurePct: 40, thresholdPct: 2, eventType: "regulatory", severity: 1, directHit: false })).toBe(false);
    expect(isMaterial({ exposurePct: 1.9, thresholdPct: 2, eventType: "news", severity: 3, directHit: true })).toBe(false);
    expect(isMaterial({ exposurePct: 0.5, thresholdPct: 2, eventType: "corporate_filing", severity: 2, directHit: true })).toBe(true);
    expect(isMaterial({ exposurePct: 0.5, thresholdPct: 2, eventType: "corporate_filing", severity: 1, directHit: true })).toBe(false);
  });
});

describe("analogues", () => {
  const series = Array.from({ length: 40 }, (_, i) => ({
    date: new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10),
    close: 100 + i,
  }));

  it("median and forward move", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(2.5);
    expect(median([])).toBeNull();
    expect(forwardMove(series, "2026-09-01", 5)).toBeCloseTo(5);
    expect(forwardMove(series, "2026-10-09", 5)).toBeNull();
  });

  it("finds same-direction analogues only and reports thin history", () => {
    const out = findAnalogues({
      event: { id: "now", publishedAt: "2026-11-20T00:00:00Z", factors: [{ factorId: "f_oil", direction: "up" }] },
      pastEvents: [
        { id: "p1", title: "Oil up before", publishedAt: "2026-09-01T00:00:00Z", factors: [{ factorId: "f_oil", direction: "up" }] },
        { id: "p2", title: "Oil down before", publishedAt: "2026-09-05T00:00:00Z", factors: [{ factorId: "f_oil", direction: "down" }] },
      ],
      heldByFactor: new Map([["f_oil", ["ril"]]]),
      prices: new Map([["ril", series]]),
    });
    expect(out).toHaveLength(1);
    expect(out[0].event_title).toBe("Oil up before");
    expect(out[0].median_move_5d_pct).toBeCloseTo(5);
    expect(out[0].median_move_20d_pct).toBeCloseTo(20);
    expect(
      findAnalogues({
        event: { id: "now", publishedAt: "2026-11-20T00:00:00Z", factors: [{ factorId: "f_oil", direction: "up" }] },
        pastEvents: [],
        heldByFactor: new Map(),
        prices: new Map(),
      }),
    ).toEqual([]);
  });
});

describe("severity", () => {
  it("applies rules by type", () => {
    expect(ruleSeverity({ type: "macro", sourceName: "FRED", title: "Brent", macroMovePct: 9, macroRulePct: 5 }).severity).toBe(3);
    expect(ruleSeverity({ type: "regulatory", sourceName: "RBI", title: "Monetary policy statement" }).severity).toBe(3);
    expect(ruleSeverity({ type: "regulatory", sourceName: "RBI", title: "Guidance for banks on model risk" }).severity).toBe(2);
    expect(ruleSeverity({ type: "regulatory", sourceName: "RBI", title: "Result of the Overnight Variable Rate Repo (VRR) auction held on December 03" }).severity).toBe(1);
    expect(ruleSeverity({ type: "regulatory", sourceName: "RBI", title: "RBI releases Annual Report of Ombudsman Scheme, 2025-26" }).severity).toBe(1);
    expect(ruleSeverity({ type: "corporate_filing", sourceName: "NSE", title: "Resignation of statutory auditor" }).severity).toBe(3);
    expect(ruleSeverity({ type: "corporate_filing", sourceName: "NSE", title: "Change in directors" }).severity).toBe(1);
  });
  it("classifier raises by at most one level", () => {
    const base = { severity: 1 as const, reason: "Routine filing" };
    expect(applyClassifierSeverity(base, 3, "x").severity).toBe(2);
    expect(applyClassifierSeverity(base, 1).severity).toBe(1);
  });
});
