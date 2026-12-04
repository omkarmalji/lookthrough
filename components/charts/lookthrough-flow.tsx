"use client";

import { useState } from "react";
import { formatInrShort, formatPct } from "@/lib/format/money";
import { cn } from "@/lib/utils";
import { useEChart } from "./use-echart";

import type { FlowData } from "@/lib/engine/flow";

const OTHER_NODES = new Set(["Other companies", "Other sectors", "Not disclosed"]);

/**
 * Look-through flow: what the client holds on the left, what it adds up to on
 * the right. Only the largest holdings and targets are drawn; the rest are
 * pooled so a 200 line portfolio stays readable.
 */
export function LookthroughFlow({ bySector, byCompany, total }: { bySector: FlowData; byCompany: FlowData; total: number }) {
  const [mode, setMode] = useState<"sector" | "company">("sector");
  const flow = mode === "sector" ? bySector : byCompany;
  const left = new Set(flow.holdings);
  const rightCount = new Set(flow.links.map((link) => link.target)).size;
  const height = Math.max(260, Math.max(left.size, rightCount) * 34 + 24);

  const ref = useEChart((theme) => {
    const names = [...new Set(flow.links.flatMap((link) => [link.source, link.target]))];
    const nodes = names.map((name, i) => {
      const pooled = OTHER_NODES.has(name) || name.startsWith("Other holdings");
      const colour = pooled ? theme.palette[4] : left.has(name) ? theme.palette[i % 3] : theme.palette[3];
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
        type: "sankey", data: nodes, links: flow.links, left: 260, right: 230, top: 8, bottom: 8, nodeWidth: 12, nodeGap: 12,
        nodeAlign: "justify", layoutIterations: 48, draggable: false,
        emphasis: { focus: "adjacency" },
        lineStyle: { color: "gradient", opacity: theme.isDark ? 0.4 : 0.32, curveness: 0.5 },
        label: {
          fontSize: 12, color: theme.ink, width: 240, overflow: "truncate",
          formatter: (info: { name: string; value: number }) => `${info.name}  ${formatPct((info.value / total) * 100)}`,
        },
        levels: [
          { depth: 0, label: { position: "left" } },
          { depth: 1, label: { position: "right" } },
        ],
      }],
    };
  }, [mode, bySector, byCompany, total]);

  return <div>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div role="group" aria-label="Right side shows" className="inline-flex rounded-lg border p-0.5 text-sm">
        {(["sector", "company"] as const).map((value) => <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)}
          className={cn("rounded-md px-3 py-1", mode === value ? "bg-secondary font-medium" : "text-muted-foreground hover:text-foreground")}>
          {value === "sector" ? "By sector" : "By company"}
        </button>)}
      </div>
      {flow.hiddenHoldings > 0 && <p className="text-xs text-muted-foreground">Largest {flow.holdings.filter((name) => !name.startsWith("Other holdings")).length} holdings drawn; {flow.hiddenHoldings} smaller ones are pooled as Other holdings.</p>}
    </div>
    <div ref={ref} role="img" aria-label="Flow from each holding to the sectors or companies it contains. The values are also in the tables on this page." className="w-full min-w-0" style={{ height }} />
  </div>;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}
