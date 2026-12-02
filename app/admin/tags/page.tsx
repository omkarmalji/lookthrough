import Link from "next/link";
import { and, eq, isNull } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { factors, instrumentFactorExposures as tags, instruments } from "@/lib/db/schema";
import { PageHeading, EmptyState } from "@/components/page-heading";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { approveTags, reviewTag } from "../reference-actions";

export const metadata = { title: "Factor tag review" };
const states = ["suggested", "approved", "rejected"] as const;

export default async function TagAdmin({ searchParams }: PageProps<"/admin/tags">) {
  await requireAdmin();
  const { view, error, saved } = await searchParams;
  const status = view === "approved" || view === "rejected" ? view : "suggested";
  const rows = await getDb().select({ tag: tags, instrument: instruments, factor: factors }).from(tags)
    .innerJoin(instruments, eq(instruments.id, tags.instrumentId)).innerJoin(factors, eq(factors.id, tags.factorId))
    .where(and(eq(tags.status, status), isNull(instruments.ownerOrgId))).orderBy(instruments.name, factors.name).limit(100);
  return <>
    <PageHeading title="Factor tag review" description="Review how companies are linked to market factors." aside={<nav aria-label="Review status" className="flex gap-1">
      {states.map((state) => <Link key={state} href={`/admin/tags?view=${state}`} aria-current={state === status ? "page" : undefined} className={buttonVariants({ variant: state === status ? "secondary" : "ghost", className: "capitalize" })}>{state}</Link>)}
    </nav>} />
    {saved && <p className="mb-3 text-sm text-brand" role="status">Review saved.</p>}{error && <p className="mb-3 text-sm text-negative" role="alert">Check the tag fields or select suggested tags.</p>}
    {status === "suggested" && rows.length > 0 && <form id="bulk-review" action={approveTags} className="mb-4"><Button type="submit">Approve selected</Button></form>}
    {rows.length ? <div className="divide-y rounded-lg border bg-card">{rows.map(({ tag, instrument, factor }) => {
      const key = `${instrument.id}:${factor.id}`;
      return <div key={key} className="p-4">
        <div className="mb-3 flex items-center gap-3">
          {status === "suggested" && <input type="checkbox" name="tag" value={key} form="bulk-review" aria-label={`Select ${instrument.name}, ${factor.name}`} className="accent-primary" />}
          <h2 className="font-medium">{instrument.name} <span className="text-sm font-normal text-muted-foreground">· {factor.name}</span></h2>
        </div>
        <form action={reviewTag} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="instrumentId" value={instrument.id} /><input type="hidden" name="factorId" value={factor.id} />
          <label className="grid gap-1 text-xs">Direction<select name="direction" className="h-8 rounded-md border bg-card px-2" defaultValue={tag.direction}><option value="positive">Positive</option><option value="negative">Negative</option><option value="mixed">Mixed</option></select></label>
          <label className="grid gap-1 text-xs">Strength<Input className="w-16" name="strength" type="number" min="1" max="3" defaultValue={tag.strength} required /></label>
          <label className="grid min-w-32 flex-1 gap-1 text-xs">Rationale<Input name="rationale" defaultValue={tag.rationale ?? ""} maxLength={600} /></label>
          <Button type="submit" name="status" value="approved" variant="outline">Approve</Button>
          <Button type="submit" name="status" value="rejected" variant="outline">Reject</Button>
          <Button type="submit" name="status" value={tag.status} variant="ghost">Save edits</Button>
        </form>
      </div>;
    })}</div> : <EmptyState title="No tags in this queue" />}
  </>;
}
