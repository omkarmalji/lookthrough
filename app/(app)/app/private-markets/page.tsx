import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { EmptyState, PageHeading } from "@/components/page-heading";
import { PrototypePrices } from "@/components/prototype-prices";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { creditRating, DealerRange, IpoStatus, MarkFreshness, pricePerShare } from "@/components/private-markets/market-labels";
import { requireWorkspace } from "@/lib/auth/session";
import { DISCLAIMER } from "@/lib/compliance/disclaimer";
import { stripDashes } from "@/lib/compliance/guard";
import { getPrivateMarkets } from "@/lib/db/queries/private-market-views";
import { formatDate } from "@/lib/format/dates";
import { formatInr, formatInrShort, formatSignedPct } from "@/lib/format/money";

export const metadata = { title: "Private markets" };

export default async function PrivateMarketsPage() {
  const workspace = await requireWorkspace();
  const { rows, now } = await getPrivateMarkets(workspace);
  return <>
    <div data-tour="private-markets">
      <PageHeading title="Private markets" description="Unlisted holdings, indicative dealer quotes and company developments." />
    </div>
    {rows.length ? <ul className="space-y-4">
      {rows.map(({ instrument, profile, valueInr, markValue, clientCount, current, changePct, headline }) => {
        const rating = creditRating(profile?.ratingAgency, profile?.rating);
        return <li key={instrument.id} className="rounded-lg border bg-card p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
            <div>
              <h2 className="font-serif text-2xl leading-tight">
                <Link href={`/app/private-markets/${instrument.id}`} className="text-brand hover:underline">
                  {stripDashes(instrument.name)} <ArrowUpRight className="inline size-4" aria-hidden />
                </Link>
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {stripDashes(profile?.sector || instrument.sector || "Sector unavailable")} · {clientCount} {clientCount === 1 ? "client" : "clients"}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {instrument.quoteSymbol && <PrototypePrices symbol={instrument.quoteSymbol} />}
              <IpoStatus status={profile?.ipoStatus} />
              <Badge variant="outline" aria-label={rating ? `Credit rating ${rating}` : undefined}>{rating ?? "No credit rating recorded"}</Badge>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-4 border-t pt-4 text-sm md:grid-cols-4">
            <div>
              <dt className="text-xs text-muted-foreground">Value held</dt>
              <dd className="num mt-1 text-base" title={formatInr(valueInr)}>{formatInrShort(valueInr)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Value at estimated mark</dt>
              <dd className="num mt-1 text-base" title={markValue === null ? undefined : formatInr(markValue)}>
                {markValue === null ? "Unavailable" : formatInrShort(markValue)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Estimated mark per share</dt>
              <dd className="num mt-1 text-base">{pricePerShare(current.mark)}</dd>
              {current.mark !== null && <dd className="text-xs text-muted-foreground">
                {changePct === null ? "No previous mark" : <><span className="num">{formatSignedPct(changePct)}</span> since previous mark</>}
              </dd>}
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Indicative dealer range</dt>
              <dd className="mt-1"><DealerRange mark={current} /></dd>
              <dd className="mt-0.5 text-xs text-muted-foreground"><MarkFreshness mark={current} now={now} /></dd>
            </div>
          </dl>
          <p className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1 border-t pt-3 text-sm">
            <span className="text-xs font-medium text-muted-foreground">Latest headline</span>
            {headline ? <>
              <Link href={`/app/events/${headline.id}`} className="text-brand hover:underline">{stripDashes(headline.title)}</Link>
              <span className="text-xs text-muted-foreground">{formatDate(headline.publishedAt)}</span>
            </> : <span className="text-muted-foreground">No company headlines yet</span>}
          </p>
        </li>;
      })}
    </ul> : <EmptyState title="No unlisted holdings yet"
      description="Import an unlisted holding or enter it manually. Open its company page to set up a profile and enable public tracking."
      action={<Button asChild><Link href="/app/import">Import holdings</Link></Button>} />}
    <p className="mt-6 text-xs text-muted-foreground">{DISCLAIMER}</p>
  </>;
}
