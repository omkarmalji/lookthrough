import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ExposureBar } from "@/components/cards/exposure-bar";
import { EmptyState } from "@/components/page-heading";
import type { ClientPortfolio } from "@/lib/db/queries/client-views";
import { assetLabels } from "@/lib/format/asset-labels";
import { formatDate, istDateString } from "@/lib/format/dates";
import { formatInr, formatInrShort, formatPct } from "@/lib/format/money";
import { stripDashes } from "@/lib/compliance/guard";
import { requireWorkspace } from "@/lib/auth/session";
import { getNriData } from "@/lib/db/queries/nri";
import { NriPosition } from "./nri-position";

export async function Holdings({ data }: { data: ClientPortfolio }) {
  const { client, rows, quotes, exposure } = data;
  if (!rows.length) return <EmptyState title="No holdings yet" description="Import a holdings file or enter a position manually."
    action={<Button asChild><Link href="/app/import">Import holdings</Link></Button>} />;
  const positions = Map.groupBy(rows, ({ instrument }) => instrument.type);
  const totals = [...positions].map(([type, group]) => ({
    type, group: [...group].sort((a, b) => b.valueInr - a.valueInr),
    total: group.reduce((sum, row) => sum + row.valueInr, 0),
  })).sort((a, b) => b.total - a.total);
  const percentage = (value: number) => exposure.totalInr > 0 ? 100 * value / exposure.totalInr : 0;
  const nri = client?.residency === "nri" || client?.residency === "oci";
  const workspace = nri ? await requireWorkspace() : null;
  const nriData = workspace ? await getNriData(workspace.user.id, workspace.org.id) : null;
  const today = istDateString();
  const latest = rows.reduce((mostRecent, row) => row.asOf > mostRecent ? row.asOf : mostRecent, "");
  return <>
    <section aria-labelledby="allocation-label" className="mb-6 rounded-lg border bg-card p-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 id="allocation-label" className="text-sm text-muted-foreground">Portfolio value</h2><p className="num mt-2 text-2xl" title={formatInr(exposure.totalInr)}>{formatInrShort(exposure.totalInr)}</p></div>
        <p className="text-xs text-muted-foreground">Latest valuation {formatDate(latest)}</p>
      </div>
      <div className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded-md bg-muted" aria-hidden>
        {totals.map(({ type, total }, index) => <span key={type} style={{ width: `${percentage(total)}%`, background: `var(--heat-${4 - index % 4})` }} />)}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
        {totals.map(({ type, total }, index) => <li key={type} className="flex items-center gap-1.5">
          <span aria-hidden className="size-2 rounded-sm" style={{ background: `var(--heat-${4 - index % 4})` }} />{assetLabels[type]} <span className="num">{formatPct(percentage(total))}</span>
        </li>)}
      </ul>
    </section>
    {nriData && nriData.related.length > 0 && <section className="mb-6 rounded-lg border bg-card p-5">
      <h2 className="font-serif text-xl">Currency and NRI updates</h2>
      <ul className="mt-2 divide-y">{nriData.related.map((event) => <li key={event.id} className="flex justify-between gap-3 py-2 text-sm">
        <Link href={`/app/events/${event.id}`} className="text-brand hover:underline">{stripDashes(event.title)}</Link><span className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(event.at)}</span>
      </li>)}</ul>
    </section>}
    <div className="space-y-5">
      {totals.map(({ type, group, total }) => <section key={type} className="overflow-hidden rounded-lg border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 sm:px-5"><h2 className="font-serif text-2xl">{assetLabels[type]}</h2><p className="num text-sm" title={formatInr(total)}>{formatInrShort(total)}</p></div>
        <ExposureBar value={percentage(total)} className="mx-4 mt-3 sm:mx-5" />
        <div className="overflow-x-auto px-4 pb-2 sm:px-5" tabIndex={0} role="region" aria-label={assetLabels[type]}>
          <table className="mt-2 w-full min-w-[510px] text-left text-sm">
            <thead className="text-xs text-muted-foreground"><tr><th scope="col" className="py-2">Holding</th><th scope="col" className="py-2 pl-3">As of</th>
              {nri && <th scope="col" className="py-2 pl-3">NRI route</th>}<th scope="col" className="py-2 pl-3 text-right">Value / Weight</th></tr></thead>
            <tbody className="divide-y">{group.map(({ holding, portfolio, instrument, valueInr, asOf }) => {
              const indications = quotes.filter((quote) => quote.instrumentId === instrument.id);
              const isUnlisted = instrument.type === "unlisted_equity";
              return <tr key={holding.id}>
                <td className="py-3">
                  <p className="font-medium">{stripDashes(instrument.name)}</p>
                  <p className="mt-1 text-xs capitalize text-muted-foreground">{portfolio.source.replaceAll("_", " ")}</p>
                  {isUnlisted && (indications.length > 1 ? <>
                    <p className="mt-1 text-xs text-muted-foreground">Per share: {formatInr(indications[0].price)} to {formatInr(indications.at(-1)?.price)}</p>
                    <p className="mt-1 text-xs text-muted-foreground">{indications.map((q) => `${stripDashes(q.sourceName)} (${formatDate(q.observedOn)})`).join(" · ")}</p>
                  </> : <p className="mt-1 text-xs text-muted-foreground">No price band available</p>)}
                </td>
                <td className="whitespace-nowrap py-3 pl-3 text-xs text-muted-foreground">{formatDate(asOf)}</td>
                {nri && <td className="align-top py-3 pl-3 text-xs text-muted-foreground"><NriPosition holding={holding} rule={nriData?.rules[instrument.type]} today={today} unlisted={isUnlisted} /></td>}
                <td className="whitespace-nowrap py-3 pl-3 text-right"><p className="num" title={formatInr(valueInr)}>{formatInrShort(valueInr)}</p><p className="num text-xs text-muted-foreground">{formatPct(percentage(valueInr))}</p></td>
              </tr>;
            })}</tbody>
          </table>
        </div>
      </section>)}
    </div>
  </>;
}
