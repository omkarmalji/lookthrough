"use client";

import { useState } from "react";
import { addManualPosition, extractConstituents } from "@/app/(app)/app/import/actions";
import type { clients, instruments } from "@/lib/db/schema";
import { assetLabels } from "@/lib/format/asset-labels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const selectStyle = "h-9 rounded-lg border border-input bg-card px-2 text-sm";

export function ImportManual({ people, parents, firm, today, parentId }: {
  people: (typeof clients.$inferSelect)[]; parents: (typeof instruments.$inferSelect)[]; firm: boolean; today: string; parentId?: string;
}) {
  const [type, setType] = useState("pms_strategy");
  const [existing, setExisting] = useState(parents.some((item) => item.id === parentId) ? parentId! : "");
  const [constituents, setConstituents] = useState("");
  const [factsheet, setFactsheet] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; message: string }>();
  const [busy, setBusy] = useState(false);
  const lookThrough = !!existing || ["pms_strategy", "aif", "mf"].includes(type);
  return <section id="manual" className="rounded-lg border bg-card p-4 sm:p-6">
    <h2 className="font-serif text-2xl">Manual entry</h2>
    <form action={async (form) => {
      setBusy(true);
      setMessage(undefined);
      try {
        const result = await addManualPosition(form);
        setMessage(result);
        if (result.ok) { setConstituents(""); setFactsheet(""); }
      } catch { setMessage({ ok: false, message: "The position could not be saved. Try again." }); }
      finally { setBusy(false); }
    }} className="mt-4 grid gap-4">
      {parents.length > 0 && <label className="grid gap-1 text-sm font-medium">Existing private instrument
        <select name="existing" className={selectStyle} value={existing} onChange={(event) => setExisting(event.target.value)}>
          <option value="">Create a position</option>{parents.map((instrument) => <option key={instrument.id} value={instrument.id}>{instrument.name}</option>)}
        </select>
      </label>}
      {!existing && <div className="grid gap-4 sm:grid-cols-2">
        {firm && <>
          <label className="grid gap-1 text-sm font-medium">Client<select className={selectStyle} name="clientId"><option value="">Choose a client</option>
            {people.map((client) => <option key={client.id} value={client.id}>{client.name}</option>)}</select></label>
          <label className="grid gap-1 text-sm font-medium">New client name<Input name="clientName" maxLength={120} /></label>
        </>}
        <label className="grid gap-1 text-sm font-medium">Asset type<select className={selectStyle} name="type" value={type} onChange={(event) => setType(event.target.value)}>
          {Object.entries(assetLabels).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </select></label>
        <label className="grid gap-1 text-sm font-medium">Instrument name or symbol<Input name="name" required maxLength={160} /></label>
        <label className="grid gap-1 text-sm font-medium">Statement value (INR)<Input name="value" type="number" min="0" step="any" /></label>
        <label className="grid gap-1 text-sm font-medium">Quantity<Input name="quantity" type="number" min="0" step="any" /></label>
        <label className="grid gap-1 text-sm font-medium">Average cost (INR)<Input name="avgCost" type="number" min="0" step="any" /></label>
        <label className="grid gap-1 text-sm font-medium">Date acquired<Input name="acquiredOn" type="date" max={today} /></label>
        {type === "unlisted_equity" && <>
          <label className="grid gap-1 text-sm font-medium">NRI route<select name="route" className={selectStyle}><option value="">Unspecified</option><option value="repatriable">Repatriable</option><option value="non_repatriable">Non-repatriable</option></select></label>
          <label className="grid gap-1 text-sm font-medium">Funding account<select name="account" className={selectStyle}><option value="">Unspecified</option><option>NRE</option><option>NRO</option><option>FCNR</option></select></label>
        </>}
      </div>}
      <label className="grid max-w-xs gap-1 text-sm font-medium">As of date<Input name="asOf" type="date" defaultValue={today} max={today} required /></label>
      {lookThrough && <div className="space-y-3 border-t pt-3">
        <label className="grid gap-1 text-sm font-medium">Constituents, as symbol and weight
          <Textarea name="constituents" value={constituents} onChange={(event) => setConstituents(event.target.value)} placeholder={"HDFCBANK,20\nINFY,12"} maxLength={20000} rows={4} />
        </label>
        <label className="grid gap-1 text-xs font-medium">Or load a constituent CSV<Input type="file" accept=".csv,text/csv" onChange={async (event) => {
          const file = event.target.files?.[0];
          if (file && file.size <= 20_000) setConstituents(await file.text());
          else if (file) setMessage({ ok: false, message: "Choose a constituent CSV under 20 KB." });
        }} /></label>
        <details className="text-sm"><summary className="cursor-pointer text-brand">Extract from a factsheet</summary>
          <label className="mt-2 grid gap-1 text-sm font-medium">Pasted factsheet text<Textarea value={factsheet} onChange={(event) => setFactsheet(event.target.value)} maxLength={20000} /></label>
          <Button type="button" variant="outline" className="mt-2" disabled={busy} onClick={async () => {
            setBusy(true);
            try {
              const result = await extractConstituents(factsheet);
              if (result.ok && result.lines) setConstituents(result.lines);
              setMessage(result);
            } finally { setBusy(false); }
          }}>Extract with AI</Button>
        </details>
        <p className="text-xs text-muted-foreground">Any remaining weight stays unmapped.</p>
      </div>}
      <div><Button type="submit" disabled={busy}>{existing ? "Save constituents" : "Save position"}</Button></div>
      {message && <p className={`text-sm ${message.ok ? "text-brand" : "text-negative"}`} role={message.ok ? "status" : "alert"}>{message.message}</p>}
    </form>
  </section>;
}
