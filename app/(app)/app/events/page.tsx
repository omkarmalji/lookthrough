import Link from "next/link";
import { ArrowUpRight, Search } from "lucide-react";
import { requireWorkspace } from "@/lib/auth/session";
import { feedFilters, getEvents } from "@/lib/db/queries/events";
import { eventLabels, severityLabel } from "@/lib/events/labels";
import { formatDate } from "@/lib/format/dates";
import { stripDashes } from "@/lib/compliance/guard";
import { EmptyState, PageHeading } from "@/components/page-heading";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const metadata = { title: "Events" };
const selectStyle = "h-9 w-full rounded-lg border border-input bg-card px-2 text-sm";

export default async function EventsPage({ searchParams }: PageProps<"/app/events">) {
  const workspace = await requireWorkspace();
  const params = await searchParams;
  const parsed = feedFilters.safeParse(Object.fromEntries(Object.entries(params).filter(([, value]) => value !== "")));
  const query = parsed.success ? parsed.data : {};
  const { rows, tags, hasMore, page } = await getEvents(workspace, query);
  const pageHref = (target: number) => {
    const next = new URLSearchParams(Object.entries(query).flatMap(([key, value]) => value === undefined || key === "page" ? [] : [[key, String(value)]]));
    if (target > 1) next.set("page", String(target));
    const text = next.toString();
    return `/app/events${text ? `?${text}` : ""}`;
  };
  return <>
    <PageHeading title="Events" description="Filings, policy decisions and market developments."
      aside={workspace.org.type !== "individual" && <Link href="/app/events/new" className={buttonVariants({ variant: "outline" })}>Create scenario</Link>} />
    <form className="mb-6 grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-3 xl:grid-cols-6">
      <label className="grid gap-1.5 text-xs font-medium sm:col-span-2 xl:col-span-2">Search titles<Input className="h-9" name="q" defaultValue={query.q} placeholder="Oil, RBI, HDFC Bank" maxLength={100} /></label>
      <label className="grid gap-1.5 text-xs font-medium">Event type<select name="type" className={selectStyle} defaultValue={query.type ?? ""}>
        <option value="">All types</option>{Object.entries(eventLabels).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></label>
      <label className="grid gap-1.5 text-xs font-medium">Factor<select name="factor" className={selectStyle} defaultValue={query.factor ?? ""}>
        <option value="">All factors</option>{tags.map((tag) => <option key={tag.id} value={tag.slug}>{tag.name}</option>)}
      </select></label>
      <label className="grid gap-1.5 text-xs font-medium">Severity<select name="severity" className={selectStyle} defaultValue={query.severity ?? ""}>
        <option value="">All levels</option>{Object.entries(severityLabel).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></label>
      <label className="grid gap-1.5 text-xs font-medium">Coverage<select name="scope" className={selectStyle} defaultValue={query.scope ?? "portfolio"}>
        <option value="portfolio">Touches my holdings</option><option value="all">All events</option>
      </select></label>
      <label className="grid gap-1.5 text-xs font-medium">From<Input className="h-9" name="from" type="date" defaultValue={query.from} /></label>
      <label className="grid gap-1.5 text-xs font-medium">Through<Input className="h-9" name="to" type="date" defaultValue={query.to} /></label>
      <div className="flex items-end"><Button type="submit" className="min-h-9"><Search aria-hidden /> Apply filters</Button></div>
    </form>
    {rows.length ? <ul className="divide-y rounded-lg border bg-card">{rows.map(({ event, touches }) => <li key={event.id}>
      <Link href={`/app/events/${event.id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-accent sm:px-5">
        <div><p className="text-xs text-muted-foreground">{eventLabels[event.type]} · {formatDate(event.publishedAt)} · {stripDashes(event.sourceName)}</p>
          <p className="mt-1 font-medium">{stripDashes(event.title)}</p></div>
        <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">{touches && <span className="hidden sm:inline">Portfolio match</span>}<ArrowUpRight className="size-4" aria-hidden /></span>
      </Link>
    </li>)}</ul> : <EmptyState title="No events match these filters" description="Change the date range or choose All events to see more." />}
    {(page > 1 || hasMore) && <nav aria-label="Event pages" className="mt-4 flex items-center justify-between gap-3 text-sm">
      {page > 1 ? <Link href={pageHref(page - 1)} className={buttonVariants({ variant: "outline" })}>Newer</Link> : <span />}
      <span className="text-muted-foreground">Page {page}</span>
      {hasMore ? <Link href={pageHref(page + 1)} className={buttonVariants({ variant: "outline" })}>Older</Link> : <span />}
    </nav>}
  </>;
}
