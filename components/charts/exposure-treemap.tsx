"use client";

import { ResponsiveContainer, Treemap, Tooltip } from "recharts";
import { formatInrShort } from "@/lib/format/money";

type Entry = { name: string; size: number; children?: Entry[] };

export function ExposureTreemap({ data }: { data: Entry[] }) {
  return <div role="img" aria-label="Treemap of portfolio value by sector and underlying company. The values are in the table below." className="h-[270px] min-w-0 sm:h-[340px]">
    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
      <Treemap type="nest" data={data} dataKey="size" nameKey="name" fill="var(--treemap-tile)" stroke="var(--card)"
        isAnimationActive={false} aspectRatio={1.55}>
        <Tooltip formatter={(value) => typeof value === "number" ? formatInrShort(value) : String(value ?? "")} />
      </Treemap>
    </ResponsiveContainer>
  </div>;
}
