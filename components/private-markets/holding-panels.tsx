import Link from "next/link";
import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { stripDashes } from "@/lib/compliance/guard";
import type { PrivateHoldingDetail } from "@/lib/db/queries/private-market-views";
import { formatDate, formatDateTime } from "@/lib/format/dates";
import { formatInr, formatInrShort, formatNumber, formatSignedPct } from "@/lib/format/money";
import { dealerLabels } from "@/lib/private-markets/profile-form";
import { creditRating, MarketSourceLink, pricePerShare } from "./market-labels";

export function HoldingPanel({ title, children }: { title: string; children: ReactNode }) {
  return <section className="min-w-0 rounded-lg border bg-card p-4 sm:p-5">
    <h2 className="mb-3 font-serif text-2xl">{title}</h2>
    {children}
  </section>;
}

export function DealerQuotes({ quotes }: Pick<PrivateHoldingDetail, "quotes">) {
  const sources = Map.groupBy(quotes, ({ source }) => source);
  if (!sources.size) return <p className="text-sm text-muted-foreground">No dealer quotes have been recorded.</p>;
  return <ul className="divide-y text-sm">{[...sources].map(([source, [latest, ...history]]) => {
    const label = Object.hasOwn(dealerLabels, source) ? dealerLabels[source as keyof typeof dealerLabels] : stripDashes(source);
    return <li key={source} className="py-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="font-medium"><MarketSourceLink url={latest.url}>{label}</MarketSourceLink></span>
        <span className="num">{pricePerShare(latest.price)}</span>
      </div>
      <QuoteTime quote={latest} />
      {history.length > 0 && <details className="mt-1">
        <summary className="cursor-pointer text-xs text-brand">Earlier observations</summary>
        <ul className="mt-1 max-h-52 divide-y overflow-y-auto">{history.map((quote) =>
          <li key={quote.observedOn} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1">
            <QuoteTime quote={quote} />
            <span className="num"><MarketSourceLink url={quote.url}>{pricePerShare(quote.price)}</MarketSourceLink></span>
          </li>
        )}</ul>
      </details>}
    </li>;
  })}</ul>;
}

function QuoteTime({ quote }: { quote: PrivateHoldingDetail["quotes"][number] }) {
  return <p className="text-xs text-muted-foreground">
    <time dateTime={quote.observedAt.toISOString()}>{formatDateTime(quote.observedAt)}</time>
    {quote.flagged && <span className="text-caution"> · Flagged for a price spike</span>}
  </p>;
}

export function PeerBasket({ peers, basketMove, sensitivities }: Pick<PrivateHoldingDetail, "peers" | "basketMove" | "sensitivities">) {
  return <>
    {peers.length ? <>
      <p className="text-sm text-muted-foreground">{peers.join(", ")}</p>
      <p className="mt-2 text-sm">
        <span className="num font-medium">{basketMove === null ? "Unavailable" : formatSignedPct(basketMove)}</span>
        <span className="text-muted-foreground"> · 30-day equal-weight return from available closes</span>
      </p>
    </> : <p className="text-sm text-muted-foreground">No listed peers configured.</p>}
    <h3 className="mt-4 border-t pt-3 text-sm font-medium">Peer-implied sensitivities</h3>
    {sensitivities.length ? <ul className="mt-2 flex flex-wrap gap-2">{sensitivities.map(({ name, direction, status }) =>
      <li key={name}><Badge variant="outline">{stripDashes(name)} · {direction}{status === "suggested" && " · Suggested"}</Badge></li>
    )}</ul> : <p className="mt-1 text-sm text-muted-foreground">No peer-implied sensitivities recorded.</p>}
  </>;
}

export function CreditRating({ profile }: Pick<PrivateHoldingDetail, "profile">) {
  const rating = creditRating(profile?.ratingAgency, profile?.rating);
  return <>
    {rating
      ? <p className="font-medium"><MarketSourceLink url={profile?.ratingUrl}>{rating}</MarketSourceLink></p>
      : <p className="text-sm text-muted-foreground">No credit rating recorded.</p>}
    {profile?.ratingDate && <p className="mt-1 text-sm text-muted-foreground">{formatDate(profile.ratingDate)}</p>}
    {!rating && profile?.ratingUrl && <p className="mt-1 text-sm"><MarketSourceLink url={profile.ratingUrl}>Agency source</MarketSourceLink></p>}
  </>;
}

export function Financials({ profile }: Pick<PrivateHoldingDetail, "profile">) {
  const hasFigures = profile?.revenueCr != null || profile?.patCr != null;
  return <>
    {profile?.financialsPeriod && <p className="mb-2 text-sm text-muted-foreground">{stripDashes(profile.financialsPeriod)}</p>}
    {hasFigures ? <dl className="grid grid-cols-2 gap-3 text-sm">
      <div><dt className="text-muted-foreground">Revenue</dt><dd className="num">{formatCrore(profile?.revenueCr)}</dd></div>
      <div><dt className="text-muted-foreground">Profit after tax</dt><dd className="num">{formatCrore(profile?.patCr)}</dd></div>
    </dl> : <p className="text-sm text-muted-foreground">No financial figures recorded.</p>}
    {profile?.financialsSourceUrl && <p className="mt-3 text-sm"><MarketSourceLink url={profile.financialsSourceUrl}>Financial statement source</MarketSourceLink></p>}
  </>;
}

function formatCrore(value: number | null | undefined) {
  return value == null ? "Unavailable" : `₹${formatNumber(value)} Cr`;
}

export function CompanyTimeline({ timeline }: Pick<PrivateHoldingDetail, "timeline">) {
  return timeline.length ? <ol className="divide-y text-sm">{timeline.map((event) =>
    <li key={event.id} className="py-2">
      <Link href={`/app/events/${event.id}`} className="font-medium text-brand hover:underline">{stripDashes(event.title)}</Link>
      <p className="mt-0.5 text-xs text-muted-foreground">
        <time dateTime={event.publishedAt.toISOString()}>{formatDateTime(event.publishedAt)}</time> · {stripDashes(event.source)}
      </p>
    </li>
  )}</ol> : <p className="text-sm text-muted-foreground">No events linked to this company yet.</p>;
}

export function CompanyHolders({ holders, firm }: Pick<PrivateHoldingDetail, "holders"> & { firm: boolean }) {
  return <ul className="divide-y text-sm">{holders.map(({ id, name, valueInr }) =>
    <li key={id} className="flex flex-wrap justify-between gap-2 py-2">
      <Link href={firm ? `/app/clients/${id}` : `/app/portfolio?client=${id}`} className="text-brand hover:underline">{stripDashes(name)}</Link>
      <span className="num" title={formatInr(valueInr)}>{formatInrShort(valueInr)}</span>
    </li>
  )}</ul>;
}
