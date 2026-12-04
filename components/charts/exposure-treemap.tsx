"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { formatInr, formatInrShort, formatPct } from "@/lib/format/money";
import { cn } from "@/lib/utils";
import { labelOn, useEChart } from "./use-echart";

export type SectorEntry = { name: string; size: number; children: { name: string; size: number }[] };

/** Companies drawn per sector; the rest become one "Other" tile so tiny slivers do not clutter the map. */
const TILES_PER_SECTOR = 14;

/**
 * Sector map first, one click to a sector's companies. A ranked list beside the
 * map carries the same numbers, is keyboard friendly and never truncates names.
 */
export function ExposureTreemap({ data }: { data: SectorEntry[] }) {
  const [selected, setSelected] = useState<string | null>(null);
  const total = data.reduce((sum, sector) => sum + sector.size, 0) || 1;
  const sectors = [...data].sort((a, b) => b.size - a.size);
  const current = selected ? sectors.find((sector) => sector.name === selected) ?? null : null;
  const colourIndex = (name: string) => Math.max(0, sectors.findIndex((sector) => sector.name === name));

  const companies = current ? [...current.children].sort((a, b) => b.size - a.size) : [];
  const tiles = current ? (() => {
    const head = companies.slice(0, TILES_PER_SECTOR);
    const rest = companies.slice(TILES_PER_SECTOR);
    const restSize = rest.reduce((sum, item) => sum + item.size, 0);
    return restSize > 0 ? [...head, { name: `Other ${rest.length} companies`, size: restSize }] : head;
  })() : sectors.map((sector) => ({ name: sector.name, size: sector.size }));

  const ref = useEChart((theme) => {
    const colourFor = (name: string) => name === "Not broken down" ? theme.palette[4] : theme.palette[colourIndex(name) % 4];
    const base = current ? colourFor(current.name) : null;
    const nodes = tiles.map((tile, i) => {
      const colour = base ?? colourFor(tile.name);
      const other = tile.name.startsWith("Other ") && current;
      return {
        name: tile.name, value: tile.size,
        itemStyle: { color: other ? theme.palette[4] : colour, opacity: current ? Math.max(0.55, 1 - i * 0.03) : 1 },
        label: { color: labelOn(other ? theme.palette[4] : colour, theme) },
      };
    });
    return {
      tooltip: {
        backgroundColor: theme.card, borderColor: theme.border, textStyle: { color: theme.ink, fontSize: 12 },
        formatter: (info: { name: string; value: number }) => !info.name ? "" :
          `<div style="font-weight:500">${escapeHtml(info.name)}</div><div style="font-family:var(--font-mono)">${formatInrShort(info.value)} · ${formatPct((info.value / total) * 100)}</div>${current ? "" : "<div style=\"opacity:.7\">Select to see companies</div>"}`,
      },
      series: [{
        type: "treemap", data: nodes, roam: false, nodeClick: false, breadcrumb: { show: false },
        top: 0, left: 0, right: 0, bottom: 0, squareRatio: 1.3,
        label: {
          show: true, fontSize: 12, lineHeight: 15, overflow: "truncate",
          formatter: (info: { name: string; value: number }) => `${info.name}\n${formatPct((info.value / total) * 100)}`,
        },
        itemStyle: { borderColor: theme.card, borderWidth: 2, gapWidth: 2 },
        levels: [{ itemStyle: { borderWidth: 0, gapWidth: 2 } }],
      }],
    };
  }, [selected, data], (params) => {
    if (!current && sectors.some((sector) => sector.name === params.name)) setSelected(params.name);
  });

  const listRows = current ? companies : sectors;
  return <div>
    <nav aria-label="Exposure level" className="mb-2 flex flex-wrap items-center gap-1 text-sm">
      <button type="button" onClick={() => setSelected(null)} className={cn("rounded px-1.5 py-0.5 hover:bg-accent", !current && "font-medium")} aria-current={!current ? "page" : undefined}>All sectors</button>
      {current && <><ChevronRight className="size-4 text-muted-foreground" aria-hidden />
        <span className="px-1.5 py-0.5 font-medium" aria-current="page">{current.name}</span>
        <span className="num text-muted-foreground">{formatInrShort(current.size)} · {formatPct((current.size / total) * 100)} · {companies.length} {companies.length === 1 ? "holding" : "holdings"}</span></>}
    </nav>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div ref={ref} role="img" aria-label={current ? `Treemap of ${current.name} by company. The same values are in the list beside it.` : "Treemap of portfolio value by sector. Select a sector to see its companies. The same values are in the list beside it."}
        className="h-[320px] w-full min-w-0 cursor-pointer sm:h-[400px]" />
      <div className="min-w-0">
        <p className="mb-1 text-xs text-muted-foreground">{current ? "Companies, largest first" : "Sectors, largest first. Select one to see its companies."}</p>
        <ol className="max-h-[380px] divide-y overflow-y-auto pr-1 text-sm">
          {listRows.map((row) => {
            const share = (row.size / total) * 100;
            const content = <>
              <span className="min-w-0 flex-1 truncate" title={row.name}>{row.name}</span>
              <span className="num whitespace-nowrap text-xs" title={formatInr(row.size)}>{formatInrShort(row.size)}</span>
              <span className="num w-12 whitespace-nowrap text-right text-xs text-muted-foreground">{formatPct(share)}</span>
            </>;
            return <li key={row.name}>{current ? <div className="flex items-center gap-2 py-1.5">{content}</div>
              : <button type="button" onClick={() => setSelected(row.name)} className="flex w-full items-center gap-2 py-1.5 text-left hover:bg-accent">{content}<ChevronRight className="size-3.5 text-muted-foreground" aria-hidden /></button>}</li>;
          })}
        </ol>
      </div>
    </div>
  </div>;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}
