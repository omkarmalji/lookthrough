import Link from "next/link";
import { ArrowRight, FileText } from "lucide-react";
import { requireWorkspace } from "@/lib/auth/session";
import { DISCLAIMER } from "@/lib/compliance/disclaimer";
import { getToday } from "@/lib/db/queries/events";
import { getGlobalMarkets } from "@/lib/db/queries/global";
import { dailySummary } from "@/lib/events/summary";
import { formatLongDate } from "@/lib/format/dates";
import { ImpactCard } from "@/components/cards/impact-card";
import { RecentEvents } from "@/components/cards/recent-events";
import { MarketStrip } from "@/components/global/market-tiles";
import { buttonVariants } from "@/components/ui/button";
import { updateCard } from "./card-actions";

export const metadata = { title: "Today" };

export default async function Today() {
  const workspace = await requireWorkspace();
  const [data, markets] = await Promise.all([
    getToday(workspace),
    getGlobalMarkets(workspace, { codes: ["DFEDTARU", "DFEDTARL", "SP500", "NASDAQCOM", "NIKKEI225", "DCOILBRENTEU", "DEXINUS", "VIXCLS"] }),
  ]);
  const firm = workspace.org.type !== "individual";
  return <>
    <header data-tour="today-summary" className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b pb-6">
      <div className="min-w-0">
        <p className="mb-3 text-xs font-medium text-muted-foreground">Today <span aria-hidden>·</span> {formatLongDate(data.now)}</p>
        <h1 className="max-w-3xl font-serif text-4xl leading-[1.04] tracking-tight sm:text-5xl lg:text-6xl">{dailySummary(firm, data)}</h1>
      </div>
      <Link href="/app/briefing" className={buttonVariants({ variant: "outline", className: "min-h-9" })}><FileText aria-hidden /> Daily briefing</Link>
    </header>
    <MarketStrip tiles={markets} />
    {data.cards.length > 0 ? <section aria-labelledby="impact-title" className="mb-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="impact-title" className="font-serif text-2xl">Impact cards</h2>
        <Link href="/app/events" className="inline-flex items-center gap-1.5 text-sm text-brand hover:underline">View events <ArrowRight className="size-4" aria-hidden /></Link>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        {data.cards.map((card, i) => <ImpactCard key={card.id} tour={i === 0} id={card.id} eventId={card.eventId} eventType={card.event.type}
          severity={card.event.severity} body={card.body} pinned={card.pinned} seen={Boolean(card.seenAt)} update={updateCard} />)}
      </div>
    </section> : <p className="mb-7 max-w-xl text-sm leading-relaxed text-muted-foreground">
      {data.clientCount === 0 ? "Import holdings to see how events touch your clients." : "Your briefing shows material changes when events match your holdings."}
    </p>}
    <RecentEvents items={data.additional} />
    <footer className="mt-8 border-t pt-4 text-xs leading-relaxed text-muted-foreground">{DISCLAIMER}</footer>
  </>;
}
