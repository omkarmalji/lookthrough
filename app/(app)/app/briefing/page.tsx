import Link from "next/link";
import { Download } from "lucide-react";
import { requireWorkspace } from "@/lib/auth/session";
import { getToday } from "@/lib/db/queries/events";
import { dailySummary } from "@/lib/events/summary";
import { formatLongDate } from "@/lib/format/dates";
import { DISCLAIMER } from "@/lib/compliance/disclaimer";
import { ImpactCard } from "@/components/cards/impact-card";
import { RecentEvents } from "@/components/cards/recent-events";
import { PageHeading } from "@/components/page-heading";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "Daily briefing" };

export default async function Briefing() {
  const workspace = await requireWorkspace();
  const data = await getToday(workspace);
  return <div className="mx-auto max-w-4xl">
    <PageHeading title="Daily briefing" description={formatLongDate(data.now)}
      aside={<Link href="/api/briefing" className={buttonVariants({ className: "no-print min-h-9", variant: "outline" })}><Download aria-hidden /> Download PDF</Link>} />
    <p className="mb-5 font-serif text-2xl">{dailySummary(workspace.org.type !== "individual", data)}</p>
    <div className="grid gap-3 md:grid-cols-2 print:grid-cols-2">
      {data.cards.slice(0, 4).map((card) => <ImpactCard key={card.id} id={card.id} eventId={card.eventId} eventType={card.event.type} severity={card.event.severity} body={card.body} compact />)}
    </div>
    <div className="mt-6"><RecentEvents items={data.additional} /></div>
    <p className="mt-6 border-t pt-3 text-xs text-muted-foreground">{DISCLAIMER}</p>
  </div>;
}
