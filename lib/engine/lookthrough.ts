import type { ConstituentLite, HoldingValue, InstrumentLite, LookthroughLine } from "./types";

export const MAX_DEPTH = 3;
const POOLED: ReadonlySet<string> = new Set(["mf", "etf", "pms_strategy", "aif"]);
export const DIRECT = "Direct";

/**
 * Keep only the latest as_of disclosure per parent and index by parent id. A real disclosure
 * always wins over an estimate, however much newer the estimate is.
 */
export function latestConstituents(rows: ConstituentLite[]): Map<string, ConstituentLite[]> {
  const disclosed = new Set(rows.filter((r) => !r.estimated).map((r) => r.parentId));
  const usable = rows.filter((r) => !r.estimated || !disclosed.has(r.parentId));
  const latest = new Map<string, string>();
  for (const r of usable) {
    const cur = latest.get(r.parentId);
    if (!cur || r.asOf > cur) latest.set(r.parentId, r.asOf);
  }
  const out = new Map<string, ConstituentLite[]>();
  for (const r of usable) {
    if (latest.get(r.parentId) !== r.asOf) continue;
    const list = out.get(r.parentId) ?? [];
    list.push(r);
    out.set(r.parentId, list);
  }
  return out;
}

export function unmappedKey(parentId: string) {
  return `unmapped:${parentId}`;
}

/**
 * Expand holdings through fund and strategy constituents down to companies. Weight a disclosure
 * does not cover becomes a "Cash and other assets" line; a pooled vehicle with no constituents at
 * all (estimates normally prevent this) becomes a "Not broken down" line named after it.
 */
export function lookThrough(
  holdings: HoldingValue[],
  constituentsByParent: Map<string, ConstituentLite[]>,
  instruments: Map<string, InstrumentLite>,
  maxDepth = MAX_DEPTH,
): LookthroughLine[] {
  const lines = new Map<string, LookthroughLine>();

  const add = (
    key: string,
    base: Omit<LookthroughLine, "valueInr" | "paths" | "bySource">,
    value: number,
    path: string,
  ) => {
    if (value <= 0) return;
    const line = lines.get(key) ?? { ...base, valueInr: 0, paths: [], bySource: {} };
    line.valueInr += value;
    if (!line.paths.includes(path)) line.paths.push(path);
    line.bySource[path] = (line.bySource[path] ?? 0) + value;
    lines.set(key, line);
  };

  const expand = (instrumentId: string, value: number, chain: string[], depth: number) => {
    const inst = instruments.get(instrumentId);
    const name = inst?.name ?? "Unknown instrument";
    const children = constituentsByParent.get(instrumentId);
    const path = chain.length ? chain.join(" > ") : DIRECT;

    if (!children?.length || depth >= maxDepth) {
      if (inst && POOLED.has(inst.type)) {
        // A fund or strategy with no usable disclosure: all of it is unmapped.
        add(unmappedKey(instrumentId), { underlyingInstrumentId: null, unmappedParentId: instrumentId, name: `Not broken down (${name})` }, value, path === DIRECT ? name : path);
      } else {
        add(instrumentId, { underlyingInstrumentId: instrumentId, name }, value, path);
      }
      return;
    }

    const totalWeight = children.reduce((s, c) => s + c.weightPct, 0);
    const scale = totalWeight > 100 ? 100 / totalWeight : 1;
    const nextChain = [...chain, name];
    for (const c of children) {
      expand(c.childId, (value * c.weightPct * scale) / 100, nextChain, depth + 1);
    }
    const covered = Math.min(totalWeight, 100);
    if (covered < 100) {
      add(
        unmappedKey(instrumentId),
        { underlyingInstrumentId: null, unmappedParentId: instrumentId, name: `Cash and other assets (${name})`, residual: true },
        (value * (100 - covered)) / 100,
        nextChain.join(" > "),
      );
    }
  };

  for (const h of holdings) {
    if (h.valueInr > 0) expand(h.instrumentId, h.valueInr, [], 0);
  }
  return [...lines.values()].sort((a, b) => b.valueInr - a.valueInr);
}

export function totalValue(lines: LookthroughLine[]): number {
  return lines.reduce((s, l) => s + l.valueInr, 0);
}

/** "HDFC Bank via Parag Parikh Flexi Cap" style labels for one line. */
export function describePaths(line: LookthroughLine): string[] {
  return line.paths.map((p) => (p === DIRECT ? `${line.name} (direct)` : `${line.name} via ${p}`));
}
