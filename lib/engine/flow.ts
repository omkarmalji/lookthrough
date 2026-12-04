import type { CompanyExposure, ExposureSummary } from "./exposure";

export type FlowLink = { source: string; target: string; value: number };
export type FlowData = { links: FlowLink[]; holdings: string[]; hiddenHoldings: number };

const DIRECT = "Direct";
/** What is actually held: the first step of a path such as "Fund > NIFTY 500 index (estimated weights)". */
export const holdingName = (via: string) => via === DIRECT ? "Direct shares" : via.split(" > ")[0];

/**
 * Links from the largest holdings to the largest sectors or companies. Smaller
 * holdings pool into "Other holdings (N)" and smaller targets into "Other ...",
 * so the chart stays readable for portfolios with hundreds of lines.
 */
export function buildFlow(summary: ExposureSummary, mode: "sector" | "company", limits = { left: 8, right: 10 }): FlowData {
  type Raw = { holding: string; target: string; value: number };
  const raw: Raw[] = [];
  for (const company of summary.companies) {
    const target = mode === "sector" ? company.sector ?? "Other" : company.name;
    for (const source of company.sources) if (source.valueInr > 0) raw.push({ holding: holdingName(source.via), target, value: source.valueInr });
  }
  for (const item of summary.unmapped) raw.push({ holding: holdingName(item.name.replace(/^Not broken down \((.+)\)$/, "$1")), target: "Not disclosed", value: item.valueInr });

  const sum = (key: "holding" | "target") => [...raw.reduce((map, row) => map.set(row[key], (map.get(row[key]) ?? 0) + row.value), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1]).map(([name]) => name);
  const holdings = sum("holding");
  const targets = sum("target").filter((name) => name !== "Not disclosed");
  const keepLeft = new Set(holdings.slice(0, limits.left));
  const keepRight = new Set(targets.slice(0, limits.right));
  const hidden = holdings.length - keepLeft.size;
  const otherLeft = `Other holdings (${hidden})`;
  const otherRight = mode === "sector" ? "Other sectors" : "Other companies";

  const left = [...keepLeft, ...(hidden > 0 ? [otherLeft] : [])];
  const leftSet = new Set(left);
  const sums = new Map<string, number>();
  for (const row of raw) {
    const source = keepLeft.has(row.holding) ? row.holding : otherLeft;
    const target = row.target === "Not disclosed" || keepRight.has(row.target) ? row.target : otherRight;
    // A target can share a name with a holding (a listed company held directly and as a fund name); rename keeps the graph two sided.
    const safeTarget = leftSet.has(target) ? `${target} (underlying)` : target;
    const key = JSON.stringify([source, safeTarget]);
    sums.set(key, (sums.get(key) ?? 0) + row.value);
  }
  const links = [...sums].map(([key, value]) => {
    const [source, target] = JSON.parse(key) as [string, string];
    return { source, target, value };
  });
  return { links, holdings: left, hiddenHoldings: hidden };
}

/** "Direct 3.1%, via 17 funds 0.8%" with the per-fund list, pooling paths that start at the same fund. */
export function sourceBreakdown(company: CompanyExposure, minPct = 0.05) {
  const direct = company.sources.find((source) => source.via === DIRECT);
  const funds = [...company.sources.filter((source) => source.via !== DIRECT)
    .reduce((map, source) => {
      const name = holdingName(source.via);
      const prev = map.get(name) ?? { name, valueInr: 0, pct: 0, estimated: false };
      return map.set(name, { name, valueInr: prev.valueInr + source.valueInr, pct: prev.pct + source.pct, estimated: prev.estimated || /estimated/i.test(source.via) });
    }, new Map<string, { name: string; valueInr: number; pct: number; estimated: boolean }>()).values()]
    .sort((a, b) => b.valueInr - a.valueInr);
  const fundsPct = funds.reduce((sum, fund) => sum + fund.pct, 0);
  return { directPct: direct?.pct ?? 0, fundsPct, fundCount: funds.length, shown: funds.filter((fund) => fund.pct >= minPct), hidden: funds.filter((fund) => fund.pct < minPct).length, funds };
}
