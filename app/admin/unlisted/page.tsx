import { and, desc, eq, isNull } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { instruments, unlistedQuotes } from "@/lib/db/schema";
import { formatDate, istDateString } from "@/lib/format/dates";
import { formatInr } from "@/lib/format/money";
import { PageHeading } from "@/components/page-heading";
import { SourceChip } from "@/components/cards/source-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addQuote } from "../reference-actions";

export const metadata = { title: "Unlisted quotes" };

export default async function QuotesAdmin({ searchParams }: PageProps<"/admin/unlisted">) {
  await requireAdmin();
  const db = getDb();
  const [{ saved, error }, assets, rows] = await Promise.all([
    searchParams,
    db.select().from(instruments).where(and(eq(instruments.type, "unlisted_equity"), isNull(instruments.ownerOrgId))).orderBy(instruments.name),
    db.select({ quote: unlistedQuotes, name: instruments.name }).from(unlistedQuotes)
      .innerJoin(instruments, eq(instruments.id, unlistedQuotes.instrumentId)).where(isNull(instruments.ownerOrgId)).orderBy(desc(unlistedQuotes.observedOn)).limit(50),
  ]);
  return <>
    <PageHeading title="Unlisted price indications" description="Record a dated quote and its source. Portfolio views use a range of recent observations." />
    {saved && <p className="mb-3 text-sm text-brand" role="status">Quote saved.</p>}{error && <p className="mb-3 text-sm text-negative" role="alert">Check the selected instrument, price, source and date.</p>}
    <form action={addQuote} className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-2 lg:grid-cols-3">
      <label className="grid gap-1 text-sm font-medium">Instrument<select name="id" required className="h-8 rounded-md border bg-card px-2"><option value="">Choose an instrument</option>{assets.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm font-medium">Price per share (INR)<Input type="number" name="price" min="0.01" step="any" required /></label>
      <label className="grid gap-1 text-sm font-medium">Observed on<Input type="date" name="observedOn" max={istDateString()} defaultValue={istDateString()} required /></label>
      <label className="grid gap-1 text-sm font-medium">Source name<Input name="sourceName" maxLength={100} required /></label>
      <label className="grid gap-1 text-sm font-medium">Source URL (optional)<Input type="url" name="sourceUrl" /></label>
      <div className="flex items-end"><Button type="submit">Save quote</Button></div>
    </form>
    <ul className="mt-5 divide-y rounded-lg border bg-card">{rows.map(({ quote, name }) => <li key={quote.id} className="flex flex-wrap justify-between gap-2 p-3 text-sm">
      <span>{name} <span className="text-xs text-muted-foreground">· {formatDate(quote.observedOn)}</span></span>
      <span className="num">{formatInr(quote.price)} <SourceChip name={quote.sourceName} url={quote.sourceUrl} publishedAt={quote.observedOn} /></span>
    </li>)}</ul>
  </>;
}
