"use client";

import { useEChart } from "@/components/charts/use-echart";
import type { PricePoint } from "@/lib/engine/analogues";
import { formatDate } from "@/lib/format/dates";
import { formatNumber } from "@/lib/format/money";

export function PriceHistory({ points }: { points: PricePoint[] }) {
  const ref = useEChart((theme) => ({
    useUTC: true,
    grid: { left: 8, right: 24, top: 12, bottom: 12, outerBoundsMode: "auto" },
    xAxis: { type: "time", axisLabel: { color: theme.muted }, axisLine: { lineStyle: { color: theme.border } } },
    yAxis: {
      type: "value", scale: true, axisLabel: { color: theme.muted, formatter: (v: number) => `₹${formatNumber(v)}` },
      splitLine: { lineStyle: { color: theme.border } },
    },
    tooltip: {
      trigger: "axis", renderMode: "richText", backgroundColor: theme.card, borderColor: theme.border,
      textStyle: { color: theme.ink }, valueFormatter: (v: number) => `₹${formatNumber(v)}`,
    },
    series: [{
      name: "Daily median", type: "line", symbolSize: 6, lineStyle: { color: theme.palette[0] },
      itemStyle: { color: theme.palette[0] }, data: points.map(({ date, close }) => [Date.parse(date), close]),
    }],
  }), [points]);
  if (!points.length) return <p className="text-sm text-muted-foreground">No portfolio quote history is available.</p>;
  return <>
    <div ref={ref} role="img" aria-label="Line chart of daily median portfolio quotes in rupees per share. Data is in the table below."
      className="h-56 w-full min-w-0" />
    <details className="mt-2 text-sm">
      <summary className="cursor-pointer text-brand">View price history data</summary>
      <div className="mt-2 max-h-56 overflow-y-auto">
        <table className="w-full text-left">
          <thead className="text-xs text-muted-foreground"><tr><th scope="col">Date</th><th scope="col" className="text-right">Median per share</th></tr></thead>
          <tbody className="divide-y">{points.toReversed().map(({ date, close }) => <tr key={date}>
            <td className="py-1"><time dateTime={date}>{formatDate(date)}</time></td><td className="num py-1 text-right">₹{formatNumber(close)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>
  </>;
}
