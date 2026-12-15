import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { PageHeading } from "@/components/page-heading";
import { PrototypePrices } from "@/components/prototype-prices";
import { CompanyProfileForm } from "@/components/private-markets/company-profile-form";
import { CompanyHolders, CompanyTimeline, CreditRating, DealerQuotes, Financials, HoldingPanel, PeerBasket } from "@/components/private-markets/holding-panels";
import { DealerRange, IpoStatus, markBasis, MarkFreshness, pricePerShare } from "@/components/private-markets/market-labels";
import { PriceHistory } from "@/components/private-markets/price-history";
import { QuoteSettingsForm } from "@/components/private-markets/quote-settings-form";
import { DEMO_READ_ONLY, isSampleWorkspace } from "@/lib/auth/demo";
import { requireWorkspace } from "@/lib/auth/session";
import { DISCLAIMER } from "@/lib/compliance/disclaimer";
import { stripDashes } from "@/lib/compliance/guard";
import { getHeldPrivateInstrument } from "@/lib/db/queries/instrument-quotes";
import { getPrivateHolding } from "@/lib/db/queries/private-market-views";
import { formatDate } from "@/lib/format/dates";
import { formatSignedPct } from "@/lib/format/money";

export const metadata = { title: "Private holding" };

export default async function PrivateHoldingPage({ params }: PageProps<"/app/private-markets/[id]">) {
  const workspace = await requireWorkspace();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const sample = isSampleWorkspace(workspace.org);
  const data = await getPrivateHolding(workspace, id);
  if (!data) {
    const instrument = await getHeldPrivateInstrument(workspace.user.id, workspace.org.id, id);
    if (!instrument) notFound();
    return <>
      <Link href="/app/portfolio" className="mb-4 inline-block text-sm text-brand hover:underline">Back to portfolio</Link>
      <PageHeading title={stripDashes(instrument.name)}
        aside={instrument.quoteSymbol && <PrototypePrices symbol={instrument.quoteSymbol} />} />
      {workspace.role === "owner" && <div id="quote-settings"><HoldingPanel title="Quote settings">
        {sample ? <p className="text-sm text-muted-foreground">{DEMO_READ_ONLY.message}</p> : <QuoteSettingsForm instrument={instrument} />}
      </HoldingPanel></div>}
    </>;
  }
  const { instrument, profile, current, changePct, now } = data;
  const firm = workspace.org.type !== "individual";
  const showForm = workspace.role === "owner" && instrument.ownerOrgId === workspace.org.id;
  const fields = [
    ["Legal name", profile?.legalName],
    ["CIN", profile?.cin],
    ["ISIN", profile?.isin ?? instrument.isin],
    ["Sector", profile?.sector || instrument.sector],
  ];

  return <>
    <Link href="/app/private-markets" className="mb-4 inline-block text-sm text-brand hover:underline">Back to private markets</Link>
    <PageHeading title={stripDashes(instrument.name)} aside={<div className="flex flex-wrap items-center gap-2">
      <IpoStatus status={profile?.ipoStatus} />
      {profile?.ipoStatus === "drhp_filed" && profile.drhpFiledOn && <span className="text-xs text-muted-foreground">{formatDate(profile.drhpFiledOn)}</span>}
      {profile?.ipoStatus === "listed" && profile.listedSymbol && <span className="text-xs text-muted-foreground">{stripDashes(profile.listedSymbol)}</span>}
      {instrument.quoteSymbol && <PrototypePrices symbol={instrument.quoteSymbol} />}
    </div>} />
    <dl className="mb-5 grid grid-cols-2 gap-4 text-sm lg:grid-cols-4">
      {fields.map(([label, value]) => <div key={label}>
        <dt className="text-xs text-muted-foreground">{label}</dt><dd className="mt-1 break-words">{value ? stripDashes(value) : "Unavailable"}</dd>
      </div>)}
    </dl>
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <HoldingPanel title="Estimated mark">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="num text-2xl">{pricePerShare(current.mark)}</span>
          {current.mark !== null && <span className="text-xs text-muted-foreground">per share</span>}
          {changePct !== null && <span className="text-xs text-muted-foreground"><span className="num">{formatSignedPct(changePct)}</span> since previous mark</span>}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">{markBasis(current)}</p>
        <dl className="mt-4 border-t pt-3 text-sm">
          <dt className="text-xs text-muted-foreground">Indicative dealer range</dt>
          <dd className="mt-1"><DealerRange mark={current} /></dd>
          <dd className="mt-1 text-xs text-muted-foreground"><MarkFreshness mark={current} now={now} /></dd>
        </dl>
      </HoldingPanel>
      <HoldingPanel title="Indicative dealer quotes"><DealerQuotes quotes={data.quotes} /></HoldingPanel>
      <HoldingPanel title="Portfolio quote history">
        <p className="text-xs text-muted-foreground">Daily median of portfolio quotes in rupees per share.</p>
        <PriceHistory points={data.history} />
      </HoldingPanel>
      <HoldingPanel title="Peer basket performance"><PeerBasket {...data} /></HoldingPanel>
      <HoldingPanel title="Credit rating"><CreditRating profile={profile} /></HoldingPanel>
      <HoldingPanel title="Financials"><Financials profile={profile} /></HoldingPanel>
      <HoldingPanel title="Company events"><CompanyTimeline timeline={data.timeline} /></HoldingPanel>
      <HoldingPanel title={firm ? "Clients holding this instrument" : "Portfolio holding"}><CompanyHolders holders={data.holders} firm={firm} /></HoldingPanel>
    </div>
    {showForm && !sample && <div id="quote-settings" className="mt-4"><HoldingPanel title="Quote settings">
      <QuoteSettingsForm instrument={instrument} />
    </HoldingPanel></div>}
    {showForm && <div className="mt-4"><HoldingPanel title="Company profile">
      {sample ? <p className="text-sm text-muted-foreground">{DEMO_READ_ONLY.message}</p> : <CompanyProfileForm instrument={instrument} profile={profile} />}
    </HoldingPanel></div>}
    <p className="mt-6 text-xs text-muted-foreground">{DISCLAIMER}</p>
  </>;
}
