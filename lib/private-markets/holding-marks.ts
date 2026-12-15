import { median } from "@/lib/engine/analogues";
import { estimatePrivateMark, type PeerCloses, type PrivateMarkQuote } from "@/lib/engine/private-mark";
import { addDaysIso } from "@/lib/format/dates";

export function holdingMarks(quotes: readonly PrivateMarkQuote[], today: string, peers: PeerCloses) {
  const current = estimatePrivateMark(quotes, today, peers);
  const latestQuoteDay = current.staleDays === null ? null : addDaysIso(today, -current.staleDays);
  const previousDay = latestQuoteDay && quotes.reduce<string | null>((date, quote) => (
    !quote.flagged && Number.isFinite(quote.price) && quote.price > 0 &&
    quote.observedOn < latestQuoteDay && (!date || quote.observedOn > date) ? quote.observedOn : date
  ), null);
  const previous = previousDay ? estimatePrivateMark(quotes, previousDay, peers).mark : null;
  const changePct = current.mark !== null && previous !== null ? (current.mark / previous - 1) * 100 : null;
  return { current, changePct };
}

export function valueAtMark(positions: readonly { quantity: number | null }[], mark: number | null) {
  if (mark === null || positions.some(({ quantity }) => quantity === null || !Number.isFinite(quantity))) return null;
  return positions.reduce((sum, { quantity }) => sum + (quantity ?? 0), 0) * mark;
}

export function dailyQuoteMedians(quotes: readonly { observedOn: string; price: number }[]) {
  return [...Map.groupBy(quotes.filter(({ price }) => Number.isFinite(price) && price > 0), ({ observedOn }) => observedOn)]
    .map(([date, rows]) => ({ date, close: median(rows.map(({ price }) => price))! }))
    .sort((a, b) => a.date.localeCompare(b.date));
}
