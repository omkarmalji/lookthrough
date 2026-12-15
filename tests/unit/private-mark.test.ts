import { describe, expect, it } from "vitest";
import { estimatePrivateMark, type PrivateMarkQuote } from "@/lib/engine/private-mark";

const today = "2026-12-15";
const quote = (price: number, observedOn: string, source = "sharescart", flagged = false): PrivateMarkQuote =>
  ({ source, price, observedOn, flagged });

describe("estimatePrivateMark", () => {
  it("uses all trusted quotes in the seven-day window and counts distinct sources", () => {
    const newestAt = new Date("2026-12-14T16:30:00Z");
    const result = estimatePrivateMark([
      quote(140, "2026-12-08", "planify"),
      quote(10, "2026-12-07"),
      quote(60, "2026-12-09"),
      quote(80, "2026-12-13", "planify"),
      { ...quote(100, "2026-12-14"), observedAt: newestAt },
      quote(500, today, "sharescart", true),
      quote(200, "2026-12-16", "wwipl"),
    ], today);
    expect(result).toEqual({
      mark: 90, low: 60, high: 140, sources: 2, basis: "dealer",
      asOf: newestAt.toISOString(), staleDays: 1, peerDriftPct: null,
    });
  });

  it("uses the median of an odd number of quotes", () => {
    expect(estimatePrivateMark([quote(80, today), quote(120, today), quote(90, today)], today).mark).toBe(90);
  });

  it("applies the equal-weight peer return to the mark while preserving the observed range", () => {
    const result = estimatePrivateMark([quote(100, "2026-12-12"), quote(120, "2026-12-11")], today, {
      FIRST: [{ date: today, close: 240 }, { date: "2026-12-11", close: 200 }, { date: "2026-12-16", close: 1_000 }],
      SECOND: [{ date: "2026-12-12", close: 50 }, { date: "2026-12-14", close: 45 }],
      NO_BASE: [{ date: today, close: 100 }],
      NO_MOVE_DATE: [{ date: "2026-12-12", close: 100 }],
      ZERO_BASE: [{ date: "2026-12-12", close: 0 }, { date: today, close: 100 }],
    });
    expect(result).toMatchObject({ basis: "dealer_with_peer_drift", asOf: "2026-12-12", staleDays: 3, low: 100, high: 120 });
    expect(result.peerDriftPct).toBeCloseTo(5);
    expect(result.mark).toBeCloseTo(115.5);
  });

  it("uses the last quote inside 30 days when the seven-day window is empty", () => {
    const newest = { ...quote(100, "2026-11-15"), observedAt: "2026-11-15T12:00:00Z" };
    expect(estimatePrivateMark([
      { ...quote(80, "2026-11-15"), observedAt: "2026-11-15T11:59:59Z" }, newest,
    ], today)).toMatchObject({
      mark: 100, low: 100, high: 100, sources: 1, basis: "dealer", asOf: newest.observedAt, staleDays: 30,
    });
  });

  it.each([[200, 120, 20], [30, 80, -20]])("caps a peer close of %s", (close, mark, peerDriftPct) => {
    const result = estimatePrivateMark([quote(100, "2026-12-01")], today, {
      PEER: [{ date: "2026-12-01", close: 100 }, { date: today, close }],
    });
    expect(result).toMatchObject({ mark, peerDriftPct, basis: "dealer_with_peer_drift" });
  });

  it("uses dealer basis through day two and when no peer has usable closes", () => {
    const peers = { PEER: [{ date: "2026-12-11", close: 100 }, { date: today, close: 120 }] };
    expect(estimatePrivateMark([quote(90, "2026-12-13")], today, peers)).toMatchObject({
      mark: 90, basis: "dealer", staleDays: 2, peerDriftPct: null,
    });
    expect(estimatePrivateMark([quote(90, "2026-12-10")], today, peers)).toMatchObject({
      mark: 90, basis: "dealer", staleDays: 5, peerDriftPct: null,
    });
  });

  it("preserves the last trusted quote as stale after day 30, even with usable peers", () => {
    const result = estimatePrivateMark([quote(100, "2026-11-14"), quote(400, today, "sharescart", true)], today, {
      PEER: [{ date: "2026-11-14", close: 100 }, { date: today, close: 120 }],
    });
    expect(result).toEqual({
      mark: 100, low: 100, high: 100, sources: 1, basis: "stale", asOf: "2026-11-14", staleDays: 31, peerDriftPct: null,
    });
  });

  it("returns no price when nothing trusted is available", () => {
    const empty = { mark: null, low: null, high: null, sources: 0, basis: "stale", asOf: null, staleDays: null, peerDriftPct: null };
    expect(estimatePrivateMark([], today)).toEqual(empty);
    expect(estimatePrivateMark([quote(500, today, "wwipl", true), quote(0, today), quote(NaN, today)], today)).toEqual(empty);
  });
});
