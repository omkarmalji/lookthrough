"use client";

import { useState } from "react";
import Link from "next/link";
import type { eventOptions } from "@/lib/db/queries/manual-events";
import { createScenario } from "@/app/(app)/app/events/new/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const select = "h-9 w-full rounded-lg border border-input bg-card px-2 text-sm";

export function ManualEventForm({ options, scope }: { options: Awaited<ReturnType<typeof eventOptions>>; scope: "admin" | "firm" }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof createScenario>>>();
  const [busy, setBusy] = useState(false);
  return <form className="grid max-w-3xl gap-4 rounded-lg border bg-card p-5 sm:p-7" action={async (form) => {
    setBusy(true);
    try { setResult(await createScenario(scope, form)); }
    catch { setResult({ ok: false, message: "The scenario could not be saved. Try again." }); }
    finally { setBusy(false); }
  }}>
    <label className="grid gap-1 text-sm font-medium">Event title<Input name="title" placeholder="Brent crude up 9% on Middle East escalation" required minLength={4} maxLength={200} /></label>
    <label className="grid gap-1 text-sm font-medium">What happened<Textarea name="summary" required minLength={10} maxLength={1000} rows={4} /></label>
    <label className="grid gap-1 text-sm font-medium">Source URL (optional)<Input name="sourceUrl" type="url" /></label>
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="grid gap-1 text-sm font-medium">Factor<select className={select} name="factorId"><option value="">Choose a factor</option>
        {options.factors.map((factor) => <option key={factor.id} value={factor.id}>{factor.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm font-medium">Direction<select className={select} name="direction" defaultValue="uncertain"><option value="up">Up</option><option value="down">Down</option><option value="uncertain">Uncertain</option></select></label>
      <label className="grid gap-1 text-sm font-medium">Severity<select className={select} name="severity" defaultValue="2"><option value="1">Low</option><option value="2">Moderate</option><option value="3">High</option></select></label>
    </div>
    <label className="grid gap-1 text-sm font-medium">Company (optional)<select className={select} name="instrumentId"><option value="">Choose a company</option>
      {options.universe.map((item) => <option key={item.id} value={item.id}>{item.name}{item.symbol ? ` · ${item.symbol}` : ""}</option>)}</select></label>
    <details className="text-sm"><summary className="cursor-pointer text-brand">More factors or companies</summary>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1 font-medium">Other factors<select multiple name="factorId" size={4} className="min-w-0 rounded-lg border bg-card p-2">
          {options.factors.map((factor) => <option key={factor.id} value={factor.id}>{factor.name}</option>)}</select></label>
        <label className="grid min-w-0 gap-1 font-medium">Other companies<select multiple name="instrumentId" size={4} className="min-w-0 rounded-lg border bg-card p-2">
          {options.universe.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      </div>
    </details>
    <div><Button type="submit" disabled={busy}>{busy ? "Saving scenario…" : "Create scenario"}</Button></div>
    {result && <p role={result.ok ? "status" : "alert"} className={`text-sm ${result.ok ? "text-brand" : "text-negative"}`}>{result.message}
      {result.ok && result.id && <> <Link href={`/app/events/${result.id}`} className="underline">View scenario</Link></>}
    </p>}
  </form>;
}
