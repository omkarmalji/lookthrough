"use client";

import { ResponsiveContainer, Treemap, Tooltip } from "recharts";
import { formatInrShort } from "@/lib/format/money";

type Entry = { name: string; size: number; children?: Entry[] };

export function ExposureTreemap({ data }: { data: Entry[] }) {
  return <div aria-hidden="true" className="h-[270px] min-w-0 sm:h-[340px]">
    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
      <Treemap data={data} dataKey="size" nameKey="name" fill="var(--chart-2)" stroke="var(--card)"
        isAnimationActive={false} aspectRatio={1.55}>
        <Tooltip formatter={(value) => typeof value === "number" ? formatInrShort(value) : String(value ?? "")} />
      </Treemap>
    </ResponsiveContainer>
  </div>;
}
