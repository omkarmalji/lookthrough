import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireWorkspace } from "@/lib/auth/session";
import { DISCLAIMER } from "@/lib/compliance/disclaimer";
import { stripDashes } from "@/lib/compliance/guard";
import { getEvent } from "@/lib/db/queries/events";
import { ANALOGUE_LABEL, NO_HISTORY_LABEL } from "@/lib/engine/analogues";
import { eventLabels, severityLabel } from "@/lib/events/labels";
import { formatDate, formatDateTime } from "@/lib/format/dates";
import { formatInr, formatInrShort, formatPct, formatSignedPct } from "@/lib/format/money";
import { PageHeading } from "@/components/page-heading";
import { ExposureBar } from "@/components/cards/exposure-bar";
import { SensitivitySplit } from "@/components/cards/impact-card";
import { SourceChip } from "@/components/cards/source-chip";
import { CopyButton } from "@/components/cards/copy-button";
import { Button } from "@/components/ui/button";
import { draftNotes } from "../../notes/actions";

export const metadata = { title: "Event detail" };

export default async function EventDetail({ params, searchParams }: PageProps<"/app/events/[id]">) {
  const workspace = await requireWorkspace();
  const { id } = await params;
  const { client } = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  const detail = await getEvent(workspace, id, typeof client === "string" && z.uuid().safeParse(client).success ? client : undefined);
  if (!detail) notFound();
  const { card, event, affected, moves } = detail;
  const body = card?.body;
  const firm = workspace.org.type !== "individual";
  return <>
    <Link href="/app/events" className="mb-5 inline-flex text-sm text-brand hover:underline">Back to events</Link>
    <PageHeading title={body?.headline ?? stripDashes(event.title)} description={`${eventLabels[event.type]} · ${severityLabel[event.severity]} severity · ${formatDateTime(event.publishedAt)}`}
      aside={body && <CopyButton text={`${body.headline}\n\n${body.what_happened}\n\n${body.why_it_touches_you}\n\n${body.disclaimer}`} />} />
    <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(235px,1fr)]">
      <div className="space-y-5">
        <section className="rounded-lg border bg-card p-5 sm:p-6">
          <h2 className="font-serif text-2xl">What happened</h2>
          <p className="mt-2 leading-relaxed">{body?.what_happened ?? stripDashes(event.summary ?? "See the original source for details.")}</p>
          {body && <><h2 className="mt-5 font-serif text-2xl">How it touches the portfolio</h2><p className="mt-2 leading-relaxed">{body.why_it_touches_you}</p></>}
        </section>
        {body && <section className="overflow-x-auto rounded-lg border bg-card p-5 sm:p-6">
          <h2 className="font-serif text-2xl">Touched holdings</h2>
          <table className="mt-3 w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground"><tr><th scope="col" className="py-2">Company and path</th><th scope="col" className="py-2 text-right">Exposure</th></tr></thead>
            <tbody className="divide-y">{body.touched_holdings.map((holding, i) => <tr key={i}>
              <td className="py-3 pr-3"><p className="font-medium">{holding.name}</p>
                <p className="mt-1 text-xs text-muted-foreground">{holding.via.map((path) => path === "Direct" ? "Held directly" : `${holding.name} via ${path}`).join(" · ")}</p>
                {holding.factor && <p className="mt-1 text-xs text-brand">{holding.factor}{holding.direction && <span className="text-muted-foreground"> · {holding.direction} sensitivity</span>}{holding.reviewed === false ? <span className="text-muted-foreground"> · unreviewed tag</span> : ""}</p>}
              </td>
              <td className="py-3 text-right"><p className="num whitespace-nowrap" title={formatInr(holding.exposure_inr)}>{formatInrShort(holding.exposure_inr)}</p><p className="num text-xs text-muted-foreground">{formatPct(holding.exposure_pct)}</p></td>
            </tr>)}</tbody>
          </table>
        </section>}
      </div>
      <aside className="space-y-5">
        {body && <section className="rounded-lg border bg-card p-5">
          <h2 className="text-sm font-medium text-muted-foreground">Total exposure</h2>
          <p className="num mt-2 text-2xl" title={formatInr(body.total_exposure_inr)}>{formatInrShort(body.total_exposure_inr)}</p>
          <p className="num mt-1 text-sm text-muted-foreground">{formatPct(body.total_exposure_pct)} of {body.affected_clients === undefined ? "portfolio" : "firm assets"}</p>
          <ExposureBar className="mt-3" value={body.total_exposure_pct} />
          {body.sensitivity && <SensitivitySplit sensitivity={body.sensitivity} total={body.total_exposure_inr} />}
        </section>}
        <section className="rounded-lg border bg-card p-5">
          <h2 className="font-serif text-xl">Sources</h2>
          <div className="mt-3"><SourceChip name={event.sourceName} url={event.sourceUrl} publishedAt={event.publishedAt.toISOString()} /></div>
          {moves.length > 0 && <><h2 className="mt-5 font-serif text-xl">Factors</h2>
            <ul className="mt-3 space-y-2 text-sm">{moves.map(({ factor, direction }) => <li className="flex justify-between gap-2" key={factor.id}><span>{stripDashes(factor.name)}</span><span className="capitalize text-muted-foreground">{direction}</span></li>)}</ul>
          </>}
        </section>
      </aside>
    </div>
    {body && <section className="mt-5 rounded-lg border bg-card p-5 sm:p-6">
      <h2 className="font-serif text-2xl">Similar past events</h2>
      <p className="mt-1 text-sm text-muted-foreground">{ANALOGUE_LABEL}</p>
      {body.analogues.length ? <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm">
        <thead className="text-xs text-muted-foreground"><tr><th scope="col" className="py-2">Past event</th><th scope="col" className="px-2 text-right">5 sessions</th><th scope="col" className="px-2 text-right">20 sessions</th><th scope="col" className="text-right">Companies</th></tr></thead>
        <tbody className="divide-y">{body.analogues.map((item, i) => <tr key={i}>
          <td className="py-3 pr-3">{item.event_title}<p className="text-xs text-muted-foreground">{formatDate(item.date)}</p></td>
          <td className="num px-2 text-right">{formatSignedPct(item.median_move_5d_pct)}</td><td className="num px-2 text-right">{formatSignedPct(item.median_move_20d_pct)}</td>
          <td className="num text-right">{item.n_companies}</td>
        </tr>)}</tbody>
      </table></div> : <p className="mt-3 text-sm">{NO_HISTORY_LABEL}</p>}
    </section>}
    {firm && affected.length > 0 && <section id="affected-clients" className="mt-5 rounded-lg border bg-card p-5 sm:p-6">
      <h2 className="font-serif text-2xl">Affected clients</h2>
      <p className="mt-1 text-sm text-muted-foreground">{affected.filter(({ impact }) => impact.isMaterial).length} above the materiality threshold, {affected.filter(({ impact }) => !impact.isMaterial).length} touched below it. Change the threshold in settings.</p>
      <form action={draftNotes} className="mt-3">
        <input type="hidden" name="event" value={id} />
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground"><tr><th scope="col" className="w-9"><span className="sr-only">Select</span></th><th scope="col" className="py-2">Client</th><th scope="col" className="text-right">Exposure</th></tr></thead>
          <tbody className="divide-y">{affected.map(({ impact, client, cardId }) => <tr key={client.id}>
            <td>{cardId && <input type="checkbox" name="client" value={client.id} aria-label={`Select ${client.name}`} className="accent-primary" />}</td>
            <td className="py-2.5 pr-2">{cardId ? <Link className="text-brand hover:underline" href={`/app/events/${id}?client=${client.id}`}>{client.name}</Link> : client.name}
              {!impact.isMaterial && <span className="ml-2 rounded-sm bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">Below threshold</span>}</td>
            <td className="num text-right" title={formatInr(impact.exposureInr)}>{formatInrShort(impact.exposureInr)} <span className="text-muted-foreground">{formatPct(impact.exposurePct)}</span></td>
          </tr>)}</tbody>
        </table>
        {affected.some((entry) => entry.cardId) && <Button type="submit" className="mt-4">Draft notes for selected</Button>}
      </form>
    </section>}
    <p className="mt-6 text-xs text-muted-foreground">{DISCLAIMER}</p>
  </>;
}
