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
  const totals = new Map<string, number>();
  for (const item of matches) totals.set(item.clientId, (totals.get(item.clientId) ?? 0) + item.exposurePct);
  const totalExposure = (clientId: string) => totals.get(clientId) ?? 0;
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
          <table className="w-full text-left text-xs"><thead className="bg-muted"><tr>
            <th scope="col" className="sticky left-0 z-10 min-w-40 bg-muted p-3 align-bottom">Client <span className="font-normal text-muted-foreground">by total exposure</span></th>
            {recent.map((event) => <th key={event.id} scope="col" className="h-56 min-w-12 px-0.5 pb-2 align-bottom font-medium">
              <Link href={`/app/events/${event.id}`} title={`${stripDashes(event.title)}, ${formatDate(event.publishedAt)}`}
                className="mx-auto block max-h-52 overflow-hidden text-ellipsis whitespace-nowrap leading-tight hover:text-brand [writing-mode:vertical-rl] rotate-180">
                {stripDashes(event.title)}
              </Link>
            </th>)}</tr></thead>
            <tbody>{[...clients].sort((a, b) => totalExposure(b.id) - totalExposure(a.id)).map((client) => <tr key={client.id}>
              <th scope="row" className="sticky left-0 z-10 whitespace-nowrap bg-card px-3 py-0.5 font-medium">
                <Link href={`/app/clients/${client.id}`} className="hover:text-brand">{stripDashes(client.name)}</Link>
              </th>
              {recent.map((event) => {
                const pct = exposures.get(`${event.id}:${client.id}`) ?? 0;
                const level = pct >= 25 ? 4 : pct >= 15 ? 3 : pct >= 8 ? 2 : pct > 0 ? 1 : 0;
                const style = { background: `var(--heat-${level})`, color: level === 4 ? "var(--primary-foreground)" : undefined };
                return <td key={event.id} className="p-0.5 text-center">
                  {pct > 0 ? <Link className="num block rounded-sm px-0.5 py-1.5 text-[11px] hover:underline" style={style} href={`/app/events/${event.id}?client=${client.id}`}
                    aria-label={`${client.name}, ${event.title}, ${formatPct(pct)} exposure`}>{pct < 0.95 ? "<1" : Math.round(pct)}</Link>
                    : <span className="num block rounded-sm px-0.5 py-1.5 text-[11px] text-muted-foreground" style={style} aria-label="No exposure">0</span>}
                </td>;
              })}
            </tr>)}</tbody>
          </table>
          <p className="border-t px-4 py-2 text-[11px] text-muted-foreground">Cells show exposure as % of each client portfolio, rounded. Select a cell to open that client card.</p>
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
