"use client";

import { useState } from "react";
import Link from "next/link";
import { Copy, Download, Search, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmImport, findInstruments, reviewCas, reviewCsv } from "@/app/(app)/app/import/actions";
import { formatInr, formatInrShort } from "@/lib/format/money";
import { genericTemplateCsv, masterKinds, type HoldingKind, type InstrumentPick, type Review, type ReviewRow } from "@/lib/imports/csv";
import { holdingsAiInstructions, holdingsExampleCsv, holdingsTemplateCsv } from "@/lib/imports/template";

const kindLabel: Record<HoldingKind, string> = {
  equity_listed: "listed equity", etf: "ETF", mf: "mutual fund", pms_strategy: "PMS strategy", aif: "AIF",
  unlisted_equity: "unlisted equity", bond: "bond", cash: "cash", other: "other asset",
};

const csvHref = (text: string) => `data:text/csv;charset=utf-8,${encodeURIComponent(text)}`;
const textHref = (text: string) => `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`;

function MapRow({ row, select }: { row: ReviewRow; select: (item: InstrumentPick) => void }) {
  const [query, setQuery] = useState(row.label ?? row.symbol);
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

function InstrumentCell({ row, template, update }: { row: ReviewRow; template: boolean; update: (patch: Partial<ReviewRow>) => void }) {
  const [searching, setSearching] = useState(false);
  const pick = (item: InstrumentPick) => { update({ instrument: item, suggested: false, private: false }); setSearching(false); };
  const keepPrivate = template && row.kind && <button type="button" className="text-xs text-brand underline" onClick={() => { update({ instrument: null, suggested: false, private: true }); setSearching(false); }}>
    Keep as private {kindLabel[row.kind]}
  </button>;
  if (searching || (!row.instrument && !row.private)) return <div className="space-y-1">
    {template && row.label && <p className="text-xs text-muted-foreground">{row.label}</p>}
    <MapRow row={row} select={pick} />
    {keepPrivate}
  </div>;
  if (row.private) return <div>
    <p>{row.label} <span className="text-xs text-muted-foreground">New private {row.kind ? kindLabel[row.kind] : "instrument"}</span></p>
    {row.kind && masterKinds.includes(row.kind) && <button type="button" className="text-xs text-brand underline" onClick={() => setSearching(true)}>Search the instrument list</button>}
  </div>;
  return <div>
    <p>{row.instrument!.name} <span className={`text-xs ${row.suggested ? "text-caution" : "text-brand"}`}>{row.suggested ? "Suggested, check" : "Matched"}</span></p>
    {template && row.label && row.label !== row.instrument!.name && <p className="text-xs text-muted-foreground">File: {row.label}</p>}
    {row.suggested && <div className="flex flex-wrap gap-x-3">
      <button type="button" className="text-xs text-brand underline" onClick={() => setSearching(true)}>Change</button>
      {keepPrivate}
    </div>}
  </div>;
}

export function ImportCsv({ firm, clients }: { firm: boolean; clients: { id: string; name: string }[] }) {
  const [review, setReview] = useState<Review | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string }>();
  const [copied, setCopied] = useState("");
  const [target, setTarget] = useState(clients.length === 1 ? clients[0].name : "");
  const template = review?.source === "Template";
  const rows = review?.rows ?? [];
  const total = rows.reduce((sum, row) => sum + row.valueInr, 0);
  const needsClient = firm && rows.some((row) => !row.client);
  const unmatched = rows.filter((row) => !row.instrument && !row.private);
  const suggested = rows.filter((row) => row.suggested).length;
  const kept = rows.filter((row) => row.private).length;
  const ready = !!rows.length && !review?.errors.length && !unmatched.length && (!needsClient || Boolean(target.trim()));
  const update = (line: number, patch: Partial<ReviewRow>) => review && setReview({ ...review, rows: review.rows.map((entry) => entry.line === line ? { ...entry, ...patch } : entry) });
  return <section className="rounded-lg border bg-card p-4 sm:p-6">
    <h2 className="font-serif text-2xl">Holdings file</h2>
    <div className="mt-3 rounded-md border bg-muted/40 p-3 sm:p-4">
      <h3 className="text-sm font-medium">Start with the holdings template</h3>
      <p className="mt-1 text-sm text-muted-foreground">Download it, ask your AI to fill it from the client statements, then upload the completed CSV here.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a download="lookthrough-holdings-template.csv" href={csvHref(holdingsTemplateCsv)} className={buttonVariants()}><Download aria-hidden /> Download template</a>
        <a download="lookthrough-holdings-example.csv" href={csvHref(holdingsExampleCsv)} className={buttonVariants({ variant: "outline" })}>Filled example</a>
        <Button type="button" variant="outline" onClick={async () => {
          try {
            await navigator.clipboard.writeText(holdingsAiInstructions);
            setCopied("AI instructions copied. Attach the statements and the blank template to your AI, then paste these instructions.");
          } catch { setCopied("Use Download AI instructions, then copy the text from that file."); }
        }}><Copy aria-hidden /> Copy AI instructions</Button>
        <a download="lookthrough-ai-instructions.txt" href={textHref(holdingsAiInstructions)} className={buttonVariants({ variant: "outline" })}>Download AI instructions</a>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Four required columns: account, investment, investment type and current value in rupees. Other fields can be blank. Sample rows must be replaced.{firm && " Fill Client only when one file covers several clients."}</p>
      {copied && <p role="status" className="mt-2 text-xs text-brand">{copied}</p>}
    </div>
    <p className="mt-3 text-sm text-muted-foreground">Zerodha and Groww holdings exports also work, as does the <a download="lookthrough-holdings-generic.csv" className="underline"
      href={csvHref(firm ? genericTemplateCsv : genericTemplateCsv.replace("Example Client,", ","))}>symbol template</a>. {firm && "Use client_name there for a file with multiple clients."}</p>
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
    {review?.errors.length ? <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-negative" role="alert">{review.errors.slice(0, 10).map((error, i) => <li key={i}>{error}</li>)}
      {review.errors.length > 10 && <li>{review.errors.length - 10} more rows need fixing.</li>}</ul> : null}
    {!!rows.length && <div className="mt-5 border-t pt-4">
      <h3 className="font-serif text-xl">{template ? "Holdings template" : review!.source} import review</h3>
      {review!.reviewWarning && <p className="mt-1 text-sm text-caution" role="status">Some positions may not reconcile. Compare quantities and values with the statement before importing.</p>}
      <p className="mt-1 text-sm text-muted-foreground">{rows.length} holdings · <span className="num" title={formatInr(total)}>{formatInrShort(total)}</span>
        {template && <> · {new Set(rows.map((row) => row.account)).size} accounts</>}</p>
      {template && <p className="mt-1 text-sm text-muted-foreground">
        {rows.length - suggested - kept - unmatched.length} matched · {suggested} suggested · {kept} kept private · {unmatched.length} need a match
      </p>}
      {template && unmatched.some((row) => row.kind) && <Button type="button" variant="outline" className="mt-2" onClick={() => setReview({
        ...review!, rows: rows.map((row) => !row.instrument && !row.private && row.kind ? { ...row, private: true } : row),
      })}>Keep {unmatched.length} unmatched as private instruments</Button>}
      {needsClient && <label className="mt-3 grid max-w-xs gap-1 text-sm font-medium">Client for rows without a name
        <Input maxLength={120} value={target} onChange={(event) => setTarget(event.target.value)} list="csv-client-names" />
        <datalist id="csv-client-names">{clients.map((client) => <option key={client.id} value={client.name} />)}</datalist>
      </label>}
      <div className="mt-3 overflow-x-auto" role="region" tabIndex={0} aria-label="Holdings import review"><table className="w-full min-w-[470px] text-left text-sm">
        <thead className="text-xs text-muted-foreground"><tr>
          {firm && <th scope="col" className="pr-3">Client</th>}
          {template && <th scope="col" className="pr-3">Account</th>}
          <th scope="col">Instrument</th><th scope="col" className="text-right">Value</th>
        </tr></thead>
        <tbody className="divide-y">{rows.map((row) => <tr key={row.line}>
          {firm && <td className="py-2 pr-3">{row.client || target || "Choose client"}</td>}
          {template && <td className="py-2 pr-3">{row.account}</td>}
          <td className="py-2 pr-2"><InstrumentCell row={row} template={template} update={(patch) => update(row.line, patch)} /></td>
          <td className="num py-2 text-right" title={formatInr(row.valueInr)}>{formatInrShort(row.valueInr)}
            {row.currency && <span className="block text-xs text-muted-foreground">{row.currency} {row.currencyValue?.toLocaleString("en-IN")} at ₹{row.fxRate}</span>}</td>
        </tr>)}</tbody>
      </table></div>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{template
        ? "Confirming replaces the previous holdings of each account in this file for that client. Accounts outside this file stay unchanged. Private instruments are visible only to your workspace and are not matched to listed company events."
        : `Confirming replaces the previous ${review!.source} snapshot for each client in this file.`}</p>
      <Button type="button" className="mt-2" disabled={!ready || busy} onClick={async () => {
        if (!ready) return;
        setBusy(true);
        try {
          const result = await confirmImport({
            source: review!.source,
            rows: rows.map(({ instrument, ...row }) => ({ ...row, client: row.client || target, instrumentId: instrument?.id })),
          });
          setFeedback(result);
          if (result.ok) setReview(null);
        } catch { setFeedback({ ok: false, message: "Import did not finish. Review the file and try again." }); }
        finally { setBusy(false); }
      }}>Confirm import</Button>
    </div>}
    {feedback && <p role={feedback.ok ? "status" : "alert"} className={`mt-3 text-sm ${feedback.ok ? "text-brand" : "text-negative"}`}>{feedback.message}{feedback.ok && <> <Link href="/app/portfolio" className="underline">View portfolio</Link></>}</p>}
  </section>;
}
