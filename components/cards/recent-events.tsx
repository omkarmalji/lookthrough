import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { eventLabels } from "@/lib/events/labels";
import { formatRelativeDay } from "@/lib/format/dates";
import type { events } from "@/lib/db/schema";
import { stripDashes } from "@/lib/compliance/guard";

export function RecentEvents({ items }: { items: (typeof events.$inferSelect)[] }) {
  if (!items.length) return null;
  return <section aria-labelledby="also-happened">
    <h2 id="also-happened" className="mb-3 font-serif text-2xl">Also happened</h2>
    <ul className="divide-y border-y">{items.map((item) => <li key={item.id}>
      <Link href={`/app/events/${item.id}`} className="group flex items-center justify-between gap-3 py-3 text-sm hover:text-brand">
        <span>{stripDashes(item.title)}</span>
        <span className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
          <span className="hidden sm:inline">{eventLabels[item.type]} · </span>{formatRelativeDay(item.publishedAt)}<ArrowUpRight className="size-3.5" aria-hidden />
        </span>
      </Link>
    </li>)}</ul>
  </section>;
}
