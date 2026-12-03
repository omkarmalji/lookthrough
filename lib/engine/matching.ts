import type { EngineEvent, FactorLite, FactorTag, LookthroughLine } from "./types";
import { DIRECT, totalValue } from "./lookthrough";

export type MatchedVia = "direct" | "lookthrough" | "factor";

export interface TouchedHolding {
  instrumentId: string;
  name: string;
  /** Routes, e.g. ["Direct", "Parag Parikh Flexi Cap"]. */
  via: string[];
  exposure_inr: number;
  exposure_pct: number;
  matched_via: MatchedVia;
  /** For factor matches: which factor and the company's tagged direction. */
  factors?: { slug: string; name: string; direction: FactorTag["direction"]; reviewed: boolean }[];
}

export interface MatchResult {
  exposureInr: number;
  exposurePct: number;
  matchedVia: MatchedVia;
  isMaterial: boolean;
  touched: TouchedHolding[];
}

const RANK: Record<MatchedVia, number> = { direct: 3, lookthrough: 2, factor: 1 };
const best = (a: MatchedVia, b: MatchedVia) => (RANK[a] >= RANK[b] ? a : b);

/**
 * Match one event against one client's look-through lines.
 * Direct: the event names a company the client holds (directly or via a fund).
 * Factor: the event moves a factor that a held company is tagged with.
 */
export function matchEvent(
  event: EngineEvent,
  lines: LookthroughLine[],
  tags: Map<string, FactorTag[]>,
  factors: Map<string, FactorLite>,
  thresholdPct: number,
): MatchResult | null {
  const total = totalValue(lines);
  if (total <= 0) return null;
  const entitySet = new Set(event.entityInstrumentIds);
  const eventFactorIds = new Set(event.factors.map((f) => f.factorId));
  const touched = new Map<string, TouchedHolding>();
  let directHit = false;

  for (const line of lines) {
    const id = line.underlyingInstrumentId;
    if (!id) continue;

    if (entitySet.has(id)) {
      const via: MatchedVia = line.paths.includes(DIRECT) ? "direct" : "lookthrough";
      if (via === "direct") directHit = true;
      touched.set(id, {
        instrumentId: id,
        name: line.name,
        via: line.paths,
        exposure_inr: line.valueInr,
        exposure_pct: (line.valueInr / total) * 100,
        matched_via: via,
      });
    }

    const hits = (tags.get(id) ?? []).filter((t) => eventFactorIds.has(t.factorId));
    if (hits.length) {
      const existing = touched.get(id);
      const factorInfo = hits.flatMap((t) => {
        const f = factors.get(t.factorId);
        return f ? [{ slug: f.slug, name: f.name, direction: t.direction, reviewed: t.status === "approved" }] : [];
      });
      if (existing) {
        existing.factors = factorInfo;
      } else {
        touched.set(id, {
          instrumentId: id,
          name: line.name,
          via: line.paths,
          exposure_inr: line.valueInr,
          exposure_pct: (line.valueInr / total) * 100,
          matched_via: "factor",
          factors: factorInfo,
        });
      }
    }
  }

  if (!touched.size) return null;
  const list = [...touched.values()].sort((a, b) => b.exposure_inr - a.exposure_inr);
  const exposureInr = list.reduce((s, t) => s + t.exposure_inr, 0);
  const exposurePct = (exposureInr / total) * 100;
  const matchedVia = list.reduce<MatchedVia>((acc, t) => best(acc, t.matched_via), "factor");

  return {
    exposureInr,
    exposurePct,
    matchedVia,
    isMaterial: isMaterial({ exposurePct, thresholdPct, eventType: event.type, severity: event.severity, directHit }),
    touched: list,
  };
}

/**
 * Material when exposure crosses the org threshold, or a filing with severity 2 or more
 * names a company the client holds directly. A company reached only through a fund
 * must clear the threshold, so a 0.1% index fund slice does not flag every client.
 * Severity 1 (routine) events are never material.
 */
export function isMaterial(args: {
  exposurePct: number;
  thresholdPct: number;
  eventType: EngineEvent["type"];
  severity: number;
  directHit: boolean;
}): boolean {
  // Routine items (daily auctions, periodic reports) never raise a card on their own.
  if (args.severity < 2) return false;
  if (args.exposurePct >= args.thresholdPct) return true;
  return args.eventType === "corporate_filing" && args.directHit && args.severity >= 2;
}
