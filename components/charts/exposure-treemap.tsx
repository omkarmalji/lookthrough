"use client";

import { formatInrShort, formatPct } from "@/lib/format/money";
import { labelOn, useEChart } from "./use-echart";

type Entry = { name: string; size: number; children?: Entry[] };

/**
 * Sector then company treemap by look-through value. Sector headers sit on top
 * of each block; clicking a sector zooms into it and the breadcrumb zooms out.
 * Colours are tints of the accent and neutrals (exposure is not good or bad).
 */
export function ExposureTreemap({ data }: { data: Entry[] }) {
  const total = data.reduce((sum, sector) => sum + sector.size, 0) || 1;
  const ref = useEChart((theme) => {
    const sectorColour = (i: number, name: string) => name === "Not broken down" ? theme.palette[4] : theme.palette[i % 4];
    const nodes = [...data].sort((a, b) => b.size - a.size).map((sector, i) => {
      const colour = sectorColour(i, sector.name);
      const text = labelOn(colour, theme);
      return {
        name: sector.name, value: sector.size,
        itemStyle: { color: colour, borderColor: colour },
        upperLabel: { color: text },
        label: { color: text },
        children: (sector.children ?? []).map((company) => ({ name: company.name, value: company.size, label: { color: text } })),
      };
    });
    return {
      tooltip: {
        backgroundColor: theme.card, borderColor: theme.border, textStyle: { color: theme.ink, fontSize: 12 },
        formatter: (info: { name: string; value: number; treePathInfo?: { name: string }[] }) => {
          const path = (info.treePathInfo ?? []).slice(1).map((step) => step.name).join(" / ") || info.name;
          return `<div style="font-weight:500">${escapeHtml(path)}</div><div style="font-family:var(--font-mono)">${formatInrShort(info.value)} · ${formatPct((info.value / total) * 100)}</div>`;
        },
      },
      series: [{
        type: "treemap", name: "All sectors", data: nodes, roam: false, nodeClick: "zoomToNode", leafDepth: 2, squareRatio: 1.4,
        top: 4, left: 0, right: 0, bottom: 34, width: "100%",
        breadcrumb: {
          show: true, bottom: 4, left: 0, height: 22, emptyItemWidth: 24,
          itemStyle: { color: theme.card, borderColor: theme.border, textStyle: { color: theme.ink } },
          emphasis: { itemStyle: { color: theme.card, textStyle: { color: theme.ink } } },
        },
        label: {
          show: true, fontSize: 11, lineHeight: 14, overflow: "truncate",
          formatter: (info: { name: string; value: number }) => `${info.name}\n${formatPct((info.value / total) * 100)}`,
        },
        upperLabel: {
          show: true, height: 22, fontSize: 12, fontWeight: 600, overflow: "truncate",
          formatter: (info: { name: string; value: number }) => `${info.name}  ${formatPct((info.value / total) * 100)}`,
        },
        itemStyle: { borderColor: theme.card, borderWidth: 2, gapWidth: 2 },
        levels: [
          { itemStyle: { borderWidth: 0, gapWidth: 3 }, upperLabel: { show: false } },
          { itemStyle: { borderWidth: 3, gapWidth: 1 }, upperLabel: { show: true } },
          { itemStyle: { borderColor: theme.card, borderWidth: 1, gapWidth: 1 }, colorAlpha: [0.78, 1] },
        ],
      }],
    };
  }, [data]);

  return <div ref={ref} role="img" aria-label="Treemap of portfolio value by sector and underlying company. Select a sector to zoom in. The values are also in the table below." className="h-[340px] w-full min-w-0 sm:h-[440px]" />;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}
