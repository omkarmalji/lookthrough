import { cn } from "@/lib/utils";

export function PrototypePrices({ symbol, className }: { symbol?: string; className?: string }) {
  return <span className={cn("inline-flex flex-wrap items-center gap-2 text-xs", className)}>
    <span className="rounded-md border px-2 py-1 text-caution">Prototype prices</span>
    {symbol && <span className="text-muted-foreground">{symbol}</span>}
  </span>;
}
