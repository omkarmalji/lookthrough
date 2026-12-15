import { daysBetweenIso } from "@/lib/format/dates";
import { median, type PricePoint } from "./analogues";

export interface PrivateMarkQuote {
  source: string;
  price: number;
  observedOn: string;
  observedAt?: Date | string;
  flagged: boolean;
}

export type PeerCloses = Readonly<Record<string, readonly PricePoint[]>>;

export interface PrivateMark {
  mark: number | null;
  low: number | null;
  high: number | null;
  sources: number;
  basis: "dealer" | "dealer_with_peer_drift" | "stale";
  asOf: string | null;
  staleDays: number | null;
  peerDriftPct: number | null;
}

function latestClose(series: readonly PricePoint[], date: string): PricePoint | undefined {
  let latest: PricePoint | undefined;
  for (const point of series) {
    if (point.date <= date && (!latest || point.date > latest.date) && Number.isFinite(point.close) && point.close > 0) {
      latest = point;
    }
  }
  return latest;
}

export function peerBasketReturn(peers: PeerCloses, from: string, today: string): number | null {
  const moves: number[] = [];
  for (const series of Object.values(peers)) {
    const base = latestClose(series, from);
    const end = latestClose(series, today);
    if (base && end && end.date > from) moves.push((end.close / base.close - 1) * 100);
  }
  if (!moves.length) return null;
  return moves.reduce((sum, move) => sum + move, 0) / moves.length;
}

const time = (quote: PrivateMarkQuote) => quote.observedAt ? new Date(quote.observedAt).valueOf() : 0;

/** The input dates use the Kolkata calendar. The range stays in observed dealer prices. */
export function estimatePrivateMark(
  quotes: readonly PrivateMarkQuote[],
  today: string,
  peers?: PeerCloses,
): PrivateMark {
  const trusted = quotes
    .filter((quote) => !quote.flagged && quote.observedOn <= today && Number.isFinite(quote.price) && quote.price > 0)
    .sort((a, b) => b.observedOn.localeCompare(a.observedOn) || time(b) - time(a));
  const newest = trusted[0];
  if (!newest) {
    return { mark: null, low: null, high: null, sources: 0, basis: "stale", asOf: null, staleDays: null, peerDriftPct: null };
  }

  const staleDays = daysBetweenIso(newest.observedOn, today);
  const recent = trusted.filter((quote) => daysBetweenIso(quote.observedOn, today) <= 7);
  const used = recent.length ? recent : [newest];
  const prices = used.map((quote) => quote.price);
  const basketMove = peers && staleDays > 2 && staleDays <= 30 ? peerBasketReturn(peers, newest.observedOn, today) : null;
  const peerDriftPct = basketMove === null ? null : Math.max(-20, Math.min(20, basketMove));

  return {
    mark: (median(prices) ?? newest.price) * (1 + (peerDriftPct ?? 0) / 100),
    low: Math.min(...prices),
    high: Math.max(...prices),
    sources: new Set(used.map((quote) => quote.source)).size,
    basis: staleDays > 30 ? "stale" : peerDriftPct === null ? "dealer" : "dealer_with_peer_drift",
    asOf: newest.observedAt instanceof Date ? newest.observedAt.toISOString() : newest.observedAt ?? newest.observedOn,
    staleDays,
    peerDriftPct,
  };
}
