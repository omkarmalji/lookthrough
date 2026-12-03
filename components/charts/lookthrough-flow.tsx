"use client";

import { formatInrShort, formatPct } from "@/lib/format/money";
import { useEChart } from "./use-echart";

export type FlowLink = { source: string; target: string; value: number };

/**
 * Look-through flow: what the client holds (direct shares, funds, PMS, AIF) on
 * the left, the underlying companies they add up to on the right.
 */
export function LookthroughFlow({ links, total, holdings }: { links: FlowLink[]; total: number; holdings: string[] }) {
  const ref = useEChart((theme) => {
    const left = new Set(holdings);
    const names = [...new Set(links.flatMap((link) => [link.source, link.target]))];
    const nodes = names.map((name, i) => {
      const colour = left.has(name) ? theme.palette[i % 3] : theme.palette[name === "Other companies" || name === "Not disclosed" ? 4 : 3];
      return { name, itemStyle: { color: colour, borderColor: colour }, label: { color: theme.ink } };
    });
    return {
      tooltip: {
        trigger: "item", backgroundColor: theme.card, borderColor: theme.border, textStyle: { color: theme.ink, fontSize: 12 },
        formatter: (info: { dataType: string; name: string; value: number; data: { source?: string; target?: string } }) => {
          const label = info.dataType === "edge" ? `${info.data.source} to ${info.data.target}` : info.name;
          return `<div style="font-weight:500">${escapeHtml(label)}</div><div style="font-family:var(--font-mono)">${formatInrShort(info.value)} · ${formatPct((info.value / total) * 100)}</div>`;
        },
      },
      series: [{
        type: "sankey", data: nodes, links, left: 250, right: 240, top: 8, bottom: 8, nodeWidth: 10, nodeGap: 9,
        nodeAlign: "justify", layoutIterations: 48, draggable: false,
        emphasis: { focus: "adjacency" },
        lineStyle: { color: "gradient", opacity: theme.isDark ? 0.35 : 0.28, curveness: 0.5 },
        label: {
          fontSize: 11, color: theme.ink, width: 230, overflow: "truncate",
          formatter: (info: { name: string; value: number }) => `${info.name}  ${formatPct((info.value / total) * 100)}`,
        },
        levels: [
          { depth: 0, label: { position: "left" } },
          { depth: 1, label: { position: "right" } },
        ],
      }],
    };
  }, [links, total, holdings]);

  return <div ref={ref} role="img" aria-label="Flow from each holding to the underlying companies it contains. The values are also in the concentration table." className="h-[420px] w-full min-w-0 sm:h-[480px]" />;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}
