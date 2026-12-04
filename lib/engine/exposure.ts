import type { FactorLite, FactorTag, InstrumentLite, LookthroughLine } from "./types";
import { DIRECT, totalValue } from "./lookthrough";

export interface CompanyExposure {
  instrumentId: string;
  name: string;
  sector: string | null;
  valueInr: number;
  pct: number;
  sources: { via: string; valueInr: number; pct: number }[];
}

export interface GroupExposure {
  key: string;
  valueInr: number;
  pct: number;
}

export interface FactorExposure {
  factorId: string;
  slug: string;
  name: string;
  positiveInr: number;
  negativeInr: number;
  mixedInr: number;
  totalInr: number;
  positivePct: number;
  negativePct: number;
  mixedPct: number;
  totalPct: number;
  /** Value backed only by tags still marked suggested. */
  unreviewedInr: number;
  companies: { instrumentId: string; name: string; valueInr: number; direction: FactorTag["direction"]; reviewed: boolean }[];
}

export interface ExposureSummary {
  totalInr: number;
  companies: CompanyExposure[];
  sectors: GroupExposure[];
  industries: GroupExposure[];
  factors: FactorExposure[];
  unmapped: { parentId: string; name: string; valueInr: number; pct: number }[];
}

const pct = (v: number, total: number) => (total > 0 ? (v / total) * 100 : 0);

/** Index factor tags by instrument, dropping rejected ones. */
export function tagsByInstrument(tags: FactorTag[]): Map<string, FactorTag[]> {
  const m = new Map<string, FactorTag[]>();
  for (const t of tags) {
    if (t.status === "rejected") continue;
    const list = m.get(t.instrumentId) ?? [];
    list.push(t);
    m.set(t.instrumentId, list);
  }
  return m;
}

/** Sector for holdings that carry none (private bonds, unlisted shares, REITs), from what they are. */
const TYPE_SECTOR: Partial<Record<InstrumentLite["type"], string>> = {
  bond: "Debt", cash: "Cash", unlisted_equity: "Unlisted equity", other: "Other assets", equity_listed: "Listed equity, sector not classified",
};

export function computeExposure(
  lines: LookthroughLine[],
  instruments: Map<string, InstrumentLite>,
  tags: Map<string, FactorTag[]>,
  factors: Map<string, FactorLite>,
): ExposureSummary {
  const totalInr = totalValue(lines);
  const companies: CompanyExposure[] = [];
  const unmapped: ExposureSummary["unmapped"] = [];
  const sectors = new Map<string, number>();
  const industries = new Map<string, number>();
  const factorAgg = new Map<string, FactorExposure>();

  for (const line of lines) {
    if (!line.underlyingInstrumentId && line.residual) {
      sectors.set("Cash and other assets", (sectors.get("Cash and other assets") ?? 0) + line.valueInr);
      industries.set("Cash and other assets", (industries.get("Cash and other assets") ?? 0) + line.valueInr);
      continue;
    }
    if (!line.underlyingInstrumentId) {
      unmapped.push({
        parentId: line.unmappedParentId ?? "",
        name: line.name,
        valueInr: line.valueInr,
        pct: pct(line.valueInr, totalInr),
      });
      sectors.set("Not broken down", (sectors.get("Not broken down") ?? 0) + line.valueInr);
      industries.set("Not broken down", (industries.get("Not broken down") ?? 0) + line.valueInr);
      continue;
    }
    const inst = instruments.get(line.underlyingInstrumentId);
    const sector = inst?.sector ?? (inst ? TYPE_SECTOR[inst.type] : undefined) ?? "Other";
    const industry = inst?.industry ?? sector;
    sectors.set(sector, (sectors.get(sector) ?? 0) + line.valueInr);
    industries.set(industry, (industries.get(industry) ?? 0) + line.valueInr);

    companies.push({
      instrumentId: line.underlyingInstrumentId,
      name: line.name,
      sector,
      valueInr: line.valueInr,
      pct: pct(line.valueInr, totalInr),
      sources: Object.entries(line.bySource)
        .map(([via, v]) => ({ via, valueInr: v, pct: pct(v, totalInr) }))
        .sort((a, b) => (a.via === DIRECT ? -1 : b.via === DIRECT ? 1 : b.valueInr - a.valueInr)),
    });

    for (const tag of tags.get(line.underlyingInstrumentId) ?? []) {
      const f = factors.get(tag.factorId);
      if (!f) continue;
      const agg =
        factorAgg.get(f.id) ??
        ({
          factorId: f.id,
          slug: f.slug,
          name: f.name,
          positiveInr: 0,
          negativeInr: 0,
          mixedInr: 0,
          totalInr: 0,
          positivePct: 0,
          negativePct: 0,
          mixedPct: 0,
          totalPct: 0,
          unreviewedInr: 0,
          companies: [],
        } satisfies FactorExposure);
      if (tag.direction === "positive") agg.positiveInr += line.valueInr;
      else if (tag.direction === "negative") agg.negativeInr += line.valueInr;
      else agg.mixedInr += line.valueInr;
      agg.totalInr += line.valueInr;
      if (tag.status !== "approved") agg.unreviewedInr += line.valueInr;
      agg.companies.push({
        instrumentId: line.underlyingInstrumentId,
        name: line.name,
        valueInr: line.valueInr,
        direction: tag.direction,
        reviewed: tag.status === "approved",
      });
      factorAgg.set(f.id, agg);
    }
  }

  const factorList = [...factorAgg.values()]
    .map((f) => ({
      ...f,
      positivePct: pct(f.positiveInr, totalInr),
      negativePct: pct(f.negativeInr, totalInr),
      mixedPct: pct(f.mixedInr, totalInr),
      totalPct: pct(f.totalInr, totalInr),
      companies: f.companies.sort((a, b) => b.valueInr - a.valueInr),
    }))
    .sort((a, b) => b.totalInr - a.totalInr);

  const group = (m: Map<string, number>) =>
    [...m.entries()]
      .map(([key, valueInr]) => ({ key, valueInr, pct: pct(valueInr, totalInr) }))
      .sort((a, b) => b.valueInr - a.valueInr);

  return {
    totalInr,
    companies: companies.sort((a, b) => b.valueInr - a.valueInr),
    sectors: group(sectors),
    industries: group(industries),
    factors: factorList,
    unmapped: unmapped.sort((a, b) => b.valueInr - a.valueInr),
  };
}

/** "HDFC Bank 14.2%: direct 6.1%, Parag Parikh Flexi Cap 4.3%, Northstar PMS 3.8%" */
export function concentrationFact(c: CompanyExposure): string {
  const parts = c.sources.map((s) => `${s.via === DIRECT ? "direct" : s.via} ${s.pct.toFixed(1)}%`);
  return `${c.name} ${c.pct.toFixed(1)}%: ${parts.join(", ")}`;
}
