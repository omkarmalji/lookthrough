export interface PastEvent {
  id: string;
  title: string;
  publishedAt: string; // ISO
  factors: { factorId: string; direction: "up" | "down" | "uncertain" }[];
}

export interface PricePoint {
  date: string; // yyyy-MM-dd
  close: number;
}

export interface Analogue {
  event_id: string;
  event_title: string;
  date: string;
  median_move_5d_pct: number | null;
  median_move_20d_pct: number | null;
  n_companies: number;
}

export const ANALOGUE_LABEL = "Past moves do not predict future moves.";
export const NO_HISTORY_LABEL = "Not enough history yet";

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Percent move from the last close on or before `date` to `n` trading days later. */
export function forwardMove(series: PricePoint[], date: string, n: number): number | null {
  let base = -1;
  for (let i = 0; i < series.length; i++) {
    if (series[i].date <= date) base = i;
    else break;
  }
  if (base < 0 || base + n >= series.length) return null;
  const from = series[base].close;
  const to = series[base + n].close;
  return from > 0 ? ((to - from) / from) * 100 : null;
}

/**
 * Past events that share a factor moving the same way. For each, the median price
 * move of the client's currently held companies tagged with those factors.
 */
export function findAnalogues(args: {
  event: { id: string; publishedAt: string; factors: { factorId: string; direction: "up" | "down" | "uncertain" }[] };
  pastEvents: PastEvent[];
  /** factorId -> held company ids tagged with it */
  heldByFactor: Map<string, string[]>;
  /** instrumentId -> ascending daily closes */
  prices: Map<string, PricePoint[]>;
  limit?: number;
}): Analogue[] {
  const want = new Map(args.event.factors.filter((f) => f.direction !== "uncertain").map((f) => [f.factorId, f.direction]));
  if (!want.size) return [];

  const candidates = args.pastEvents
    .filter((p) => p.id !== args.event.id && p.publishedAt < args.event.publishedAt)
    .map((p) => ({ p, overlap: p.factors.filter((f) => want.get(f.factorId) === f.direction).map((f) => f.factorId) }))
    .filter((c) => c.overlap.length > 0)
    .sort((a, b) => b.overlap.length - a.overlap.length || b.p.publishedAt.localeCompare(a.p.publishedAt));

  const out: Analogue[] = [];
  for (const { p, overlap } of candidates) {
    const companies = new Set(overlap.flatMap((f) => args.heldByFactor.get(f) ?? []));
    const date = p.publishedAt.slice(0, 10);
    const m5: number[] = [];
    const m20: number[] = [];
    let n = 0;
    for (const id of companies) {
      const series = args.prices.get(id);
      if (!series?.length) continue;
      const a = forwardMove(series, date, 5);
      const b = forwardMove(series, date, 20);
      if (a == null) continue;
      n++;
      m5.push(a);
      if (b != null) m20.push(b);
    }
    if (n === 0) continue;
    out.push({
      event_id: p.id,
      event_title: p.title,
      date,
      median_move_5d_pct: median(m5),
      median_move_20d_pct: median(m20),
      n_companies: n,
    });
    if (out.length >= (args.limit ?? 3)) break;
  }
  return out;
}
