import { formatPct } from "@/lib/format/money";
import { cn } from "@/lib/utils";

export function ExposureBar({ value, className }: { value: number; className?: string }) {
  return <div title={formatPct(value)} aria-hidden className={cn("h-1.5 overflow-hidden rounded-full bg-muted", className)}>
    <div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
  </div>;
}
