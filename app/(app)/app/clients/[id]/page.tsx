import Link from "next/link";
import { notFound } from "next/navigation";
import { requireFirm } from "@/lib/auth/session";
import { getClientCards, getClientPortfolio } from "@/lib/db/queries/client-views";
import { stripDashes } from "@/lib/compliance/guard";
import { EmptyState, PageHeading } from "@/components/page-heading";
import { Holdings } from "@/components/portfolio/holdings";
import { Exposure } from "@/components/portfolio/exposure";
import { ImpactCard } from "@/components/cards/impact-card";
import { buttonVariants } from "@/components/ui/button";
import { updateCard } from "../../card-actions";

export const metadata = { title: "Client portfolio" };

export default async function ClientDetail({ params, searchParams }: PageProps<"/app/clients/[id]">) {
  const workspace = await requireFirm();
  const { id } = await params;
  const { view } = await searchParams;
  const tab = view === "exposure" || view === "cards" ? view : "portfolio";
  const data = await getClientPortfolio(workspace, id);
  if (!data.client) notFound();
  const cards = tab === "cards" ? await getClientCards(workspace, id) : [];
  return <>
    <Link href="/app/clients" className="mb-4 inline-block text-sm text-brand hover:underline">Back to clients</Link>
    <PageHeading title={stripDashes(data.client.name)} description={data.client.residency === "resident" ? "Resident client" : `${data.client.residency.toUpperCase()} · ${data.client.countryCode}`}
      aside={<nav aria-label="Client profile views" className="flex gap-1 rounded-lg border bg-card p-1">
        {["portfolio", "exposure", "cards"].map((name) => <Link key={name} href={`/app/clients/${id}?view=${name}`}
          aria-current={tab === name ? "page" : undefined} className={buttonVariants({ variant: tab === name ? "secondary" : "ghost", className: "capitalize" })}>{name}</Link>)}
      </nav>} />
    {tab === "portfolio" && <Holdings data={data} />}
    {tab === "exposure" && <Exposure summary={data.exposure} estimated={data.estimated} />}
    {tab === "cards" && (cards.length ? <div className="grid gap-4 xl:grid-cols-2">{cards.map((card) => <ImpactCard key={card.id} id={card.id} eventId={card.eventId}
      eventType={card.event.type} severity={card.event.severity} body={card.body} pinned={card.pinned} seen={Boolean(card.seenAt)} update={updateCard} clientId={id} />)}</div>
      : <EmptyState title="No impact cards" description="Material events for this client will appear here." />)}
  </>;
}
