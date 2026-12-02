"use client";

import { useState } from "react";
import Papa from "papaparse";
import { readSheet } from "read-excel-file/browser";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { uploadDisclosure } from "@/app/admin/reference-actions";

export function DisclosureUpload({ funds, today }: { funds: { id: string; name: string }[]; today: string }) {
  const [sheet, setSheet] = useState<string[][]>([]);
  const [parent, setParent] = useState("");
  const [day, setDay] = useState(today);
  const [identifier, setIdentifier] = useState("0");
  const [weight, setWeight] = useState("1");
  const [factor, setFactor] = useState("1");
  const [status, setStatus] = useState<{ ok: boolean; message: string }>();
  const [busy, setBusy] = useState(false);
  const columns = sheet[0] ?? [];
  const rows = sheet.slice(1).filter((row) => row.some(Boolean)).map((row) => {
    const key = row[Number(identifier)] ?? "";
    const text = row[Number(weight)] ?? "";
    return { key, weight: text ? Number(text.replace(/%$/, "")) * (text.endsWith("%") ? 1 : Number(factor)) : NaN };
  });
  const select = "h-8 rounded-md border bg-card px-2 text-sm";
  return <section className="rounded-lg border bg-card p-4">
    <h2 className="font-serif text-2xl">Mutual fund constituents</h2>
    <p className="mt-1 text-sm text-muted-foreground">Choose a fund and map the identifier and weight columns. The first row must contain headers.</p>
    <div className="mt-3 grid gap-3 sm:grid-cols-3">
      <label className="grid gap-1 text-sm font-medium">Fund<select className={select} value={parent} onChange={(event) => setParent(event.target.value)}>
        <option value="">Choose a fund</option>{funds.map((fund) => <option key={fund.id} value={fund.id}>{fund.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm font-medium">As of date<Input type="date" max={today} value={day} onChange={(event) => setDay(event.target.value)} /></label>
      <label className="grid gap-1 text-sm font-medium">Disclosure file<Input type="file" accept=".csv,.xlsx" onChange={async (event) => {
        const file = event.target.files?.[0];
        setStatus(undefined);
        setSheet([]);
        if (!file) return;
        if (file.size > 1_000_000) {
          setStatus({ ok: false, message: "Choose a file under 1 MB." });
          return;
        }
        try {
          const data = file.name.toLowerCase().endsWith(".xlsx")
            ? (await readSheet(file)).map((row) => row.map((value) => String(value ?? "")))
            : Papa.parse<string[]>(await file.text(), { skipEmptyLines: "greedy" }).data;
          if (data.length < 2 || data.length > 201 || data[0].length < 2) {
            setStatus({ ok: false, message: "Use a header and up to 200 constituent rows." });
            return;
          }
          setSheet(data);
        } catch { setStatus({ ok: false, message: "Could not read the spreadsheet." }); }
      }} /></label>
    </div>
    {columns.length > 0 && <div className="mt-4 grid gap-3 border-t pt-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-sm font-medium">Name, symbol or ISIN column<select className={select} value={identifier} onChange={(event) => setIdentifier(event.target.value)}>
          {columns.map((name, i) => <option key={i} value={i}>{name || `Column ${i + 1}`}</option>)}</select></label>
        <label className="grid gap-1 text-sm font-medium">Weight column<select className={select} value={weight} onChange={(event) => setWeight(event.target.value)}>
          {columns.map((name, i) => <option key={i} value={i}>{name || `Column ${i + 1}`}</option>)}</select></label>
        <label className="grid gap-1 text-sm font-medium">Weight format<select className={select} value={factor} onChange={(event) => setFactor(event.target.value)}>
          <option value="1">Percentage (12 or 12%)</option><option value="100">Fraction (0.12)</option></select></label>
      </div>
      <p className="text-sm text-muted-foreground">{rows.length} rows · {rows.reduce((sum, row) => sum + (row.weight || 0), 0).toFixed(2)}% total weight</p>
      <ul className="divide-y text-sm">{rows.slice(0, 5).map((row, i) => <li key={i} className="flex justify-between py-1.5"><span>{row.key || "Missing identifier"}</span><span className="num">{Number.isFinite(row.weight) ? `${row.weight}%` : "Invalid weight"}</span></li>)}</ul>
      <p className="text-xs text-muted-foreground">Saving replaces any constituent disclosure already recorded for this fund and date.</p>
      <div><Button type="button" disabled={busy || !parent || !day || weight === identifier || rows.some((row) => !row.key || !Number.isFinite(row.weight))}
        onClick={async () => {
          setBusy(true);
          try { setStatus(await uploadDisclosure({ parent, asOf: day, rows })); }
          catch { setStatus({ ok: false, message: "Could not save the disclosure. Try again." }); }
          finally { setBusy(false); }
        }}>Save disclosure</Button></div>
    </div>}
    {status && <p role={status.ok ? "status" : "alert"} className={`mt-3 text-sm ${status.ok ? "text-brand" : "text-negative"}`}>{status.message}</p>}
  </section>;
}
