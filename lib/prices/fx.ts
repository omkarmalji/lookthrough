import type { PricePoint } from "@/lib/engine/analogues";
import type { Observation } from "@/lib/ingestion/fred";
import type { QuoteCurrency } from "./quote-settings";

export type FxRates = { usdInr: readonly Observation[]; eurUsd: readonly Observation[] };

export function fxWindowStart(date: string): string {
  const start = new Date(`${date}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 7);
  return start.toISOString().slice(0, 10);
}

function latestRate(observations: readonly Observation[], date: string, earliest: string) {
  let latest: Observation | undefined;
  for (const row of observations) {
    if (row.date >= earliest && row.date <= date && (!latest || row.date > latest.date)
      && Number.isFinite(row.value) && row.value > 0) {
      latest = row;
    }
  }
  return latest?.value;
}

export function closeInInr({ date, close }: PricePoint, currency: QuoteCurrency, rates: FxRates): number | null {
  if (currency === "INR") return close;
  const earliest = fxWindowStart(date);
  const usdInr = latestRate(rates.usdInr, date, earliest);
  if (usdInr === undefined) return null;
  if (currency === "USD") return close * usdInr;
  const eurUsd = latestRate(rates.eurUsd, date, earliest);
  return eurUsd === undefined ? null : close * eurUsd * usdInr;
}
