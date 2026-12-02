"use client";

import { useState } from "react";
import Link from "next/link";
import { Download, Search, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmImport, findInstruments, reviewCas, reviewCsv } from "@/app/(app)/app/import/actions";
import { formatInr, formatInrShort } from "@/lib/format/money";
import { templateCsv, type InstrumentPick, type Review, type ReviewRow } from "@/lib/imports/csv";

function MapRow({ row, select }: { row: ReviewRow; select: (item: InstrumentPick) => void }) {
  const [query, setQuery] = useState(row.symbol);
  const [options, setOptions] = useState<InstrumentPick[]>([]);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  return <div className="min-w-52">
    <div className="flex gap-1">
      <Input aria-label={`Find instrument for row ${row.line}`} value={query} onChange={(event) => setQuery(event.target.value)} />
      <Button type="button" variant="outline" aria-label={`Search row ${row.line}`} disabled={busy} onClick={async () => {
        setBusy(true);
        try { setOptions(await findInstruments(query)); } finally { setSearched(true); setBusy(false); }
      }}><Search aria-hidden /></Button>
    </div>
    {searched && !options.length && <p className="mt-1 text-xs text-muted-foreground">No matching instruments.</p>}
    {!!options.length && <ul className="mt-1 max-h-32 divide-y overflow-auto rounded-md border">{options.map((item) => <li key={item.id}>
      <button type="button" className="w-full px-2 py-1.5 text-left text-xs hover:bg-accent" onClick={() => select(item)}>{item.name}{item.nseSymbol ? ` · ${item.nseSymbol}` : ""}</button>
    </li>)}</ul>}
  </div>;
}

export function ImportCsv({ firm, clients }: { firm: boolean; clients: { id: string; name: string }[] }) {
  const [review, setReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string }>();
  const [target, setTarget] = useState(clients.length === 1 ? clients[0].name : "");
  const total = review?.rows.reduce((sum, row) => sum + row.valueInr, 0) ?? 0;
  const needsClient = firm && !!review?.rows.some((row) => !row.client);
  const ready = !!review?.rows.length && !review.errors.length && review.rows.every((row) => row.instrument) && (!needsClient || Boolean(target.trim()));
  return <section className="rounded-lg border bg-card p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-serif text-2xl">Broker CSV</h2>
      <a download="lookthrough-holdings.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(firm ? templateCsv : templateCsv.replace("Example Client,", ","))}`}
        className={buttonVariants({ variant: "outline" })}><Download aria-hidden /> Download template</a>
    </div>
    <p className="mt-2 text-sm text-muted-foreground">Review a Zerodha, Groww or generic export before importing. {firm && "Use client_name for a file with multiple clients."}</p>
    <form action={async (form) => {
      setBusy(true);
      setFeedback(undefined);
      try { setReview(await reviewCsv(form)); }
      catch { setFeedback({ ok: false, message: "Could not review the file. Try a CSV under 750 KB." }); }
      finally { setBusy(false); }
    }} className="mt-4 flex flex-wrap items-end gap-2">
      <label className="grid gap-1 text-xs font-medium">Holdings file<Input type="file" name="file" accept=".csv,text/csv" required disabled={busy} /></label>
      <Button type="submit" disabled={busy}><Upload aria-hidden /> Review CSV</Button>
    </form>
    <details className="mt-4 border-t pt-3" open={review?.source === "CAS" || undefined}>
      <summary className="cursor-pointer text-sm font-medium text-brand">Import a CAS PDF</summary>
      <form action={async (form) => {
        setBusy(true);
        setFeedback(undefined);
        try { setReview(await reviewCas(form)); }
        catch { setFeedback({ ok: false, message: "Could not review the statement. Try an original PDF under 5 MB." }); }
        finally { setBusy(false); }
      }} className="mt-3 flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-xs font-medium">CAS PDF<Input type="file" name="pdf" accept=".pdf,application/pdf" required disabled={busy} /></label>
        <label className="grid gap-1 text-xs font-medium">Statement password<Input type="password" name="password" autoComplete="off" maxLength={512} disabled={busy} /></label>
        <Button type="submit" disabled={busy}>Review statement</Button>
      </form>
    </details>
    {review?.errors.length ? <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-negative" role="alert">{review.errors.slice(0, 10).map((error, i) => <li key={i}>{error}</li>)}</ul> : null}
    {!!review?.rows.length && <div className="mt-5 border-t pt-4">
      <h3 className="font-serif text-xl">{review.source} import review</h3>
      {review.reviewWarning && <p className="mt-1 text-sm text-caution" role="status">Some positions may not reconcile. Compare quantities and values with the statement before importing.</p>}
      <p className="mt-1 text-sm text-muted-foreground">{review.rows.length} holdings · <span className="num" title={formatInr(total)}>{formatInrShort(total)}</span></p>
      {needsClient && <label className="mt-3 grid max-w-xs gap-1 text-sm font-medium">Client for rows without a name
        <Input maxLength={120} value={target} onChange={(event) => setTarget(event.target.value)} list="csv-client-names" />
        <datalist id="csv-client-names">{clients.map((client) => <option key={client.id} value={client.name} />)}</datalist>
      </label>}
      <div className="mt-3 overflow-x-auto" role="region" tabIndex={0} aria-label="Holdings import review"><table className="w-full min-w-[470px] text-left text-sm">
        <thead className="text-xs text-muted-foreground"><tr>{firm && <th scope="col" className="pr-3">Client</th>}<th scope="col">Instrument</th><th scope="col" className="text-right">Value</th></tr></thead>
        <tbody className="divide-y">{review.rows.map((row) => <tr key={row.line}>
          {firm && <td className="py-2 pr-3">{row.client || target || "Choose client"}</td>}
          <td className="py-2 pr-2">{row.instrument ? <p>{row.instrument.name} <span className="text-xs text-brand">Matched</span></p>
            : <MapRow row={row} select={(item) => setReview({ ...review, rows: review.rows.map((entry) => entry.line === row.line ? { ...entry, instrument: item } : entry) })} />}</td>
          <td className="num py-2 text-right" title={formatInr(row.valueInr)}>{formatInrShort(row.valueInr)}</td>
        </tr>)}</tbody>
      </table></div>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Confirming replaces the previous {review.source} snapshot for each client in this file.</p>
      <Button type="button" className="mt-2" disabled={!ready || busy} onClick={async () => {
        if (!ready) return;
        setBusy(true);
        try {
          const result = await confirmImport({ source: review.source, rows: review.rows.map(({ instrument, ...row }) => ({ ...row, client: row.client || target, instrumentId: instrument?.id })) });
          setFeedback(result);
          if (result.ok) setReview(null);
        } catch { setFeedback({ ok: false, message: "Import did not finish. Review the file and try again." }); }
        finally { setBusy(false); }
      }}>Confirm import</Button>
    </div>}
    {feedback && <p role={feedback.ok ? "status" : "alert"} className={`mt-3 text-sm ${feedback.ok ? "text-brand" : "text-negative"}`}>{feedback.message}{feedback.ok && <> <Link href="/app/portfolio" className="underline">View portfolio</Link></>}</p>}
  </section>;
}
