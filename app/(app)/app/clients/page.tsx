import Link from "next/link";
import { requireFirm } from "@/lib/auth/session";
import { getClientsDirectory } from "@/lib/db/queries/client-views";
import { EmptyState, PageHeading } from "@/components/page-heading";
import { buttonVariants } from "@/components/ui/button";
import { formatInr, formatInrShort, formatPct } from "@/lib/format/money";
import { formatDate } from "@/lib/format/dates";
import { stripDashes } from "@/lib/compliance/guard";

export const metadata = { title: "Clients" };

export default async function ClientsPage({ searchParams }: PageProps<"/app/clients">) {
  const workspace = await requireFirm();
  const { view } = await searchParams;
  const heatmap = view === "heatmap";
  const { clients, matches, recent } = await getClientsDirectory(workspace);
  const exposures = new Map(matches.map((item) => [`${item.eventId}:${item.clientId}`, item.exposurePct]));
  return <>
    <PageHeading title="Clients" description={`${clients.length} ${clients.length === 1 ? "client" : "clients"} in ${workspace.org.name}`}
      aside={<nav aria-label="Client view" className="flex gap-1 rounded-lg border bg-card p-1">
        <Link aria-current={!heatmap ? "page" : undefined} href="/app/clients" className={buttonVariants({ variant: heatmap ? "ghost" : "secondary" })}>Directory</Link>
        <Link aria-current={heatmap ? "page" : undefined} href="/app/clients?view=heatmap" className={buttonVariants({ variant: heatmap ? "secondary" : "ghost" })}>Heatmap</Link>
      </nav>} />
    {!clients.length ? <EmptyState title="No clients yet" description="Import a multi-client file to create clients and add their holdings."
      action={<Link href="/app/import" className={buttonVariants()}>Import holdings</Link>} /> : heatmap
      ? <section className="rounded-lg border bg-card">
        <div className="flex flex-wrap items-end justify-between gap-2 p-4">
          <div><h2 className="font-serif text-2xl">Exposure heatmap</h2><p className="text-xs text-muted-foreground">Last 14 days · share of each client portfolio</p></div>
          <div className="flex items-center gap-1 text-xs text-muted-foreground">0% {[0, 1, 2, 3, 4].map((level) => <span key={level} aria-hidden className="size-3 rounded-sm" style={{ background: `var(--heat-${level})` }} />)} 25%+</div>
        </div>
        {recent.length ? <div className="w-full overflow-auto border-t" role="region" aria-label="Client exposure heatmap" tabIndex={0}>
          <table className="w-full text-left text-xs"><thead className="bg-muted"><tr><th scope="col" className="sticky left-0 z-10 min-w-44 bg-muted p-3">Event</th>
            {clients.map((client) => <th key={client.id} scope="col" className="min-w-24 px-2 py-3 text-center">{client.name}</th>)}</tr></thead>
            <tbody className="divide-y">{recent.map((event) => <tr key={event.id}>
              <th scope="row" className="sticky left-0 z-10 bg-card p-3 font-medium">
                <Link href={`/app/events/${event.id}`} className="hover:text-brand">{stripDashes(event.title)}</Link>
                <p className="mt-1 font-normal text-muted-foreground">{formatDate(event.publishedAt)}</p>
              </th>
              {clients.map((client) => {
                const pct = exposures.get(`${event.id}:${client.id}`) ?? 0;
                const level = pct >= 25 ? 4 : pct >= 15 ? 3 : pct >= 8 ? 2 : pct > 0 ? 1 : 0;
                const style = { background: `var(--heat-${level})`, color: level === 4 ? "var(--primary-foreground)" : undefined };
                return <td key={client.id} className="p-1 text-center">
                  {pct > 0 ? <Link className="num block rounded-sm px-1 py-2 hover:underline" style={style} href={`/app/events/${event.id}?client=${client.id}`}
                    aria-label={`${client.name}, ${event.title}, ${formatPct(pct)} exposure`}>{formatPct(pct)}</Link>
                    : <span className="num block rounded-sm px-1 py-2" style={style}>0%</span>}
                </td>;
              })}
            </tr>)}</tbody>
          </table>
        </div> : <p className="px-4 pb-4 text-sm text-muted-foreground">No recent portfolio matches.</p>}
      </section>
      : <div className="overflow-x-auto rounded-lg border bg-card" role="region" aria-label="Clients directory" tabIndex={0}>
        <table className="w-full min-w-[650px] text-left text-sm">
          <thead className="bg-muted text-xs text-muted-foreground"><tr><th scope="col" className="p-3 pl-4">Client</th><th scope="col">Residency</th><th scope="col" className="text-right">Portfolio value</th><th scope="col" className="pl-4">Top factors</th><th scope="col" className="p-3 text-right">Events this week</th></tr></thead>
          <tbody className="divide-y">{clients.map((client) => <tr key={client.id}>
            <td className="p-3 pl-4"><Link href={`/app/clients/${client.id}`} className="font-medium text-brand hover:underline">{stripDashes(client.name)}</Link></td>
            <td className="capitalize text-muted-foreground">{client.residency === "resident" ? "Resident" : `${client.residency.toUpperCase()} · ${client.countryCode}`}</td>
            <td className="num whitespace-nowrap text-right" title={formatInr(client.total)}>{formatInrShort(client.total)}</td>
            <td className="pl-4 text-xs text-muted-foreground">{client.factors.map((item) => `${stripDashes(item.name)} ${formatPct(item.totalPct)}`).join(" · ") || "-"}</td>
            <td className="num p-3 text-right">{client.eventsThisWeek}</td>
          </tr>)}</tbody>
        </table>
      </div>}
  </>;
}
