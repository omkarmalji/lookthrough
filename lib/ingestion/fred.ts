import { z } from "zod";
import { fetchSource } from "./normalize";

export type Observation = { date: string; value: number };

const apiResponse = z.object({
  observations: z.array(z.object({ date: z.iso.date(), value: z.string() })),
});

/** Parses FRED's public graph CSV ("observation_date,CODE"). Blank and "." values are gaps, not zeros. */
export function parseFredCsv(text: string, start: string): Observation[] {
  return text.split(/\r?\n/).slice(1).flatMap((line) => {
    const [date, raw = ""] = line.split(",");
    const value = raw.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date ?? "") || !value || value === "." || !Number.isFinite(Number(value))) return [];
    return date >= start ? [{ date, value: Number(value) }] : [];
  });
}

/**
 * Daily observations from `start`. Uses the FRED API when a key is set, otherwise
 * the keyless CSV that backs FRED's own charts. One request per series.
 */
export async function fetchFredSeries(code: string, start: string): Promise<Observation[]> {
  const key = process.env.FRED_API_KEY;
  if (key) {
    const url = new URL("https://api.stlouisfed.org/fred/series/observations");
    url.search = new URLSearchParams({ api_key: key, series_id: code, file_type: "json", sort_order: "asc", observation_start: start }).toString();
    const response = await fetchSource(url, "FRED");
    return apiResponse.parse(await response.json()).observations.flatMap(({ date, value }) =>
      value.trim() && Number.isFinite(Number(value)) ? [{ date, value: Number(value) }] : []);
  }
  const url = new URL("https://fred.stlouisfed.org/graph/fredgraph.csv");
  url.search = new URLSearchParams({ id: code, cosd: start }).toString();
  const response = await fetchSource(url, "FRED", { Accept: "text/csv" });
  return parseFredCsv(await response.text(), start);
}

/** Move of the latest value against the last observation at least `windowDays` earlier. */
export function seriesMove(values: Observation[], windowDays: number, addDays: (iso: string, days: number) => string) {
  const latest = values.at(-1);
  if (!latest) return null;
  const cutoff = addDays(latest.date, -windowDays);
  const base = values.findLast((row) => row.date <= cutoff);
  if (!base || base.value === 0) return null;
  return { latest, base, pct: (latest.value - base.value) / Math.abs(base.value) * 100, change: latest.value - base.value };
}

/** Event title. Rates read in percentage points, everything else in percent. */
export function moveTitle(name: string, unit: string, move: NonNullable<ReturnType<typeof seriesMove>>, windowDays: number) {
  const span = windowDays === 1 ? "in a day" : `in ${windowDays} days`;
  const way = move.change < 0 ? "down" : "up";
  if (unit === "%") return `${name} ${way} ${Math.abs(move.change).toFixed(2)} points to ${move.latest.value.toFixed(2)}% ${span}`;
  return `${name} ${way} ${Math.abs(move.pct).toFixed(1)}% ${span}`;
}

/**
 * A move stays above its rule for every day of the window after it happens.
 * Raise it once: skip when the series already has an event inside the window.
 */
export function alreadyRaised(lastEventDate: string | null, latestDate: string, windowDays: number, addDays: (iso: string, days: number) => string) {
  return lastEventDate !== null && lastEventDate > addDays(latestDate, -windowDays);
}
