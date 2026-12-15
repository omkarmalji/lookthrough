import Link from "next/link";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/page-heading";
import type { ClientPortfolio } from "@/lib/db/queries/client-views";
import { assetLabels } from "@/lib/format/asset-labels";
import { formatDate, istDateString } from "@/lib/format/dates";
import { formatInr, formatInrShort, formatPct } from "@/lib/format/money";
import { stripDashes } from "@/lib/compliance/guard";
import { requireWorkspace } from "@/lib/auth/session";
import { isSampleWorkspace } from "@/lib/auth/demo";
import { getNriData } from "@/lib/db/queries/nri";
import { NriPosition } from "./nri-position";
import { HoldingsTable, type HoldingRow } from "./holdings-table";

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
  const workspace = await requireWorkspace();
  const canEditQuotes = workspace.role === "owner" && !isSampleWorkspace(workspace.org);
  const nriData = nri ? await getNriData(workspace.user.id, workspace.org.id) : null;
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
    <HoldingsTable nri={nri} rows={rows.map(({ holding, portfolio, instrument, valueInr, asOf }): HoldingRow => {
      const indications = quotes.filter((quote) => quote.instrumentId === instrument.id);
      const isUnlisted = instrument.type === "unlisted_equity";
      const ownedHere = instrument.ownerOrgId === workspace.org.id;
      return {
        id: holding.id, name: stripDashes(instrument.name), type: instrument.type, typeLabel: assetLabels[instrument.type],
        account: stripDashes(portfolio.name), asOf, valueInr, pct: percentage(valueInr),
        quoteSymbol: ownedHere ? instrument.quoteSymbol ?? undefined : undefined,
        quoteSettingsHref: ownedHere && canEditQuotes ? `/app/private-markets/${instrument.id}#quote-settings` : undefined,
        notes: !isUnlisted ? [] : indications.length > 1 ? [
          `Per share: ${formatInr(indications[0].price)} to ${formatInr(indications.at(-1)?.price)}`,
          indications.map((q) => `${stripDashes(q.sourceName)} (${formatDate(q.observedOn)})`).join(" · "),
        ] : ["No price band available"],
        extra: nri ? <NriPosition holding={holding} rule={nriData?.rules[instrument.type]} today={today} unlisted={isUnlisted} /> : undefined,
      };
    })} />
  </>;
}
