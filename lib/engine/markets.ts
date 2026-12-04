/** Pure helpers for the Global markets panel: latest value, changes and a sparkline per series. */

export type Point = { date: string; value: number };
export type Change = { change: number; pct: number; since: string } | null;

export interface MarketTile {
  code: string;
  name: string;
  short: string;
  unit: string;
  group: string;
  latest: Point;
  day: Change;
  month: Change;
  year: Change;
  /** The last date the value changed and by how much, for step series such as the Fed target. */
  lastStep: { date: string; change: number } | null;
  spark: number[];
}

const shift = (iso: string, days: number) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

function changeSince(latest: Point, base: Point | undefined): Change {
  if (!base || base.value === 0 || base.date === latest.date) return null;
  return { change: latest.value - base.value, pct: (latest.value - base.value) / Math.abs(base.value) * 100, since: base.date };
}

export function marketTile(meta: Omit<MarketTile, "latest" | "day" | "month" | "year" | "lastStep" | "spark">, input: Point[], sparkDays = 90): MarketTile | null {
  const points = [...input].sort((a, b) => a.date.localeCompare(b.date));
  const latest = points.at(-1);
  if (!latest) return null;
  const before = (days: number) => points.findLast((point) => point.date <= shift(latest.date, -days));
  let lastStep: MarketTile["lastStep"] = null;
  for (let i = points.length - 1; i > 0; i--) {
    if (points[i].value !== points[i - 1].value) { lastStep = { date: points[i].date, change: points[i].value - points[i - 1].value }; break; }
  }
  const sparkFrom = shift(latest.date, -sparkDays);
  return {
    ...meta, latest,
    day: changeSince(latest, points.at(-2)),
    month: changeSince(latest, before(30)),
    year: changeSince(latest, before(365)),
    lastStep,
    spark: points.filter((point) => point.date >= sparkFrom).map((point) => point.value),
  };
}

/** SVG polyline points for a sparkline in a width by height box. */
export function sparkPath(values: number[], width: number, height: number): string {
  if (values.length < 2) return "";
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  return values.map((value, i) => `${(i / (values.length - 1) * width).toFixed(1)},${(height - 1 - (value - min) / span * (height - 2)).toFixed(1)}`).join(" ");
}

/** Headlines from several outlets often repeat: keep the first of each normalised title. */
export function uniqueByTitle<T extends { title: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    const key = row.title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
