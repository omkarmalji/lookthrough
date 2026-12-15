import Link from "next/link";
import type { MarketTile } from "@/lib/engine/markets";
import { sparkPath } from "@/lib/engine/markets";
import { formatDate } from "@/lib/format/dates";
import { formatNumber, formatSignedPct } from "@/lib/format/money";
import { cn } from "@/lib/utils";

const GROUPS = [
  { key: "rates", label: "US rates" },
  { key: "indices", label: "World indices" },
  { key: "commodities", label: "Oil and currency" },
] as const;

const isRate = (tile: MarketTile) => tile.unit === "%";

/** Rates move in points; prices and indices in percent. */
function changeText(tile: MarketTile, change: MarketTile["day"]) {
  if (!change) return "-";
  if (isRate(tile)) return `${change.change > 0 ? "+" : ""}${change.change.toFixed(2)} pts`;
  return formatSignedPct(change.pct);
}

function valueText(tile: MarketTile, lower?: MarketTile) {
  if (lower) return `${lower.latest.value.toFixed(2)} to ${tile.latest.value.toFixed(2)}%`;
  if (isRate(tile)) return `${tile.latest.value.toFixed(2)}%`;
  return formatNumber(tile.latest.value);
}

function Spark({ values }: { values: number[] }) {
  const points = sparkPath(values, 120, 32);
  if (!points) return null;
  return <svg viewBox="0 0 120 32" className="h-8 w-full text-brand" aria-hidden preserveAspectRatio="none">
    <polyline points={points} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
  </svg>;
}

function Tile({ tile, lower }: { tile: MarketTile; lower?: MarketTile }) {
  const title = lower ? "Fed target range" : tile.short;
  return <li className="flex min-w-0 flex-col rounded-md border bg-background/40 p-3">
    <div className="flex items-baseline justify-between gap-2">
      <p className="truncate text-xs font-medium text-muted-foreground" title={tile.name}>{title}</p>
      <p className="whitespace-nowrap text-[11px] text-muted-foreground">{formatDate(tile.latest.date)}</p>
    </div>
    <p className="num mt-1 text-lg leading-tight">{valueText(tile, lower)}</p>
    {lower ? <p className="mt-1 text-xs text-muted-foreground">
      {tile.lastStep ? `Last move ${tile.lastStep.change > 0 ? "up" : "down"} ${Math.abs(tile.lastStep.change).toFixed(2)} pts on ${formatDate(tile.lastStep.date)}` : "No change in the last year"}
    </p> : <p className="num mt-1 text-xs text-muted-foreground">
      <span className={cn(tile.day && tile.day.change !== 0 && "text-foreground")}>{changeText(tile, tile.day)}</span> day
      <span aria-hidden> · </span>{changeText(tile, tile.month)} 1M<span aria-hidden> · </span>{changeText(tile, tile.year)} 1Y
    </p>}
    <div className="mt-2"><Spark values={tile.spark} /></div>
  </li>;
}

/** All tracked series in three groups. The Fed target shows as one range tile. */
export function MarketTiles({ tiles }: { tiles: MarketTile[] }) {
  const lower = tiles.find((tile) => tile.code === "DFEDTARL");
  return <div className="grid gap-5">
    {GROUPS.map((group) => {
      const members = tiles.filter((tile) => tile.group === group.key && tile.code !== "DFEDTARL");
      if (!members.length) return null;
      return <div key={group.key}>
        <h3 className="mb-2 text-sm font-medium">{group.label}</h3>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
          {members.map((tile) => <Tile key={tile.code} tile={tile} lower={tile.code === "DFEDTARU" ? lower : undefined} />)}
        </ul>
      </div>;
    })}
    <p className="text-xs text-muted-foreground">Daily closes from FRED (Federal Reserve Bank of St. Louis). Some series publish a few days late; each tile shows its own date. Lines show the last 90 days.</p>
  </div>;
}

/** One line strip for Today: a handful of series, linking to the Global page. */
export function MarketStrip({ tiles }: { tiles: MarketTile[] }) {
  if (!tiles.length) return null;
  const lower = tiles.find((tile) => tile.code === "DFEDTARL");
  return <Link href="/app/global" className="mb-7 block rounded-lg border bg-card px-4 py-3 hover:bg-accent sm:px-5">
    <span className="sr-only">Global markets, open the Global page: </span>
    <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
      {tiles.filter((tile) => tile.code !== "DFEDTARL").map((tile) => <li key={tile.code} className="whitespace-nowrap">
        <span className="text-muted-foreground">{tile.code === "DFEDTARU" && lower ? "Fed target" : tile.short}</span>{" "}
        <span className="num">{valueText(tile, tile.code === "DFEDTARU" ? lower : undefined)}</span>{" "}
        {tile.code !== "DFEDTARU" && <span className="num text-xs text-muted-foreground">{changeText(tile, tile.day)}</span>}
      </li>)}
    </ul>
  </Link>;
}
