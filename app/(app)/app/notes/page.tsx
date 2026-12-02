import Link from "next/link";
import { z } from "zod";
import { requireFirm } from "@/lib/auth/session";
import { getNotes } from "@/lib/db/queries/notes";
import { getEvent } from "@/lib/db/queries/events";
import { stripDashes } from "@/lib/compliance/guard";
import { formatDateTime } from "@/lib/format/dates";
import { formatPct } from "@/lib/format/money";
import { EmptyState, PageHeading } from "@/components/page-heading";
import { Button, buttonVariants } from "@/components/ui/button";
import { draftNotes } from "./actions";

export const metadata = { title: "Client notes" };

export default async function Notes({ searchParams }: PageProps<"/app/notes">) {
  const workspace = await requireFirm();
  const params = await searchParams;
  const eventId = z.uuid().safeParse(params.event);
  const [notes, input] = await Promise.all([
    getNotes(workspace), eventId.success ? getEvent(workspace, eventId.data) : null,
  ]);
  const available = input?.affected.filter((entry) => entry.cardId) ?? [];
  return <>
    <PageHeading title="Client notes" description="Review, edit and export event updates for clients." />
    {params.drafted === "yes" && <p className="mb-4 text-sm text-brand" role="status">Selected client notes are ready.</p>}
    {params.error && <p className="mb-4 text-sm text-negative" role="alert">Select at least one client with an impact card, up to 25.</p>}
    {input && available.length ? <section className="mb-5 rounded-lg border bg-card p-5">
      <h2 className="font-serif text-2xl">{stripDashes(input.event.title)}</h2>
      <form action={draftNotes} className="mt-3">
        <input type="hidden" name="event" value={input.event.id} />
        <fieldset className="max-h-64 space-y-2 overflow-auto"><legend className="mb-2 text-xs font-medium text-muted-foreground">Select clients</legend>
          {available.map(({ client, impact }) => <label className="flex items-center gap-3 text-sm" key={client.id}>
            <input className="accent-primary" type="checkbox" name="client" value={client.id} />
            <span>{stripDashes(client.name)} <span className="num text-xs text-muted-foreground">{formatPct(impact.exposurePct)}</span></span>
          </label>)}
        </fieldset>
        <Button className="mt-4" type="submit">Draft notes</Button>
      </form>
    </section> : null}
    {notes.length ? <ul className="divide-y rounded-lg border bg-card">{notes.map(({ note, client, event }) => <li key={note.id}>
      <Link href={`/app/notes/${note.id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-accent">
        <div><p className="font-medium">{stripDashes(client.name)}</p><p className="mt-1 text-xs text-muted-foreground">{stripDashes(event?.title ?? "Client update")}</p></div>
        <div className="text-right"><p className="text-sm capitalize">{note.status}</p><p className="mt-1 text-xs text-muted-foreground">{formatDateTime(note.updatedAt)}</p></div>
      </Link>
    </li>)}</ul> : <EmptyState title="No client notes yet" description="Open an event and select affected clients to start a draft."
      action={<Link href="/app/events" className={buttonVariants({ variant: "outline" })}>View events</Link>} />}
  </>;
}
