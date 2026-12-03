"use client";

import { useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import Link from "next/link";
import type { eventOptions } from "@/lib/db/queries/manual-events";
import { createScenario, suggestScenario } from "@/app/(app)/app/events/new/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const select = "h-9 w-full rounded-lg border border-input bg-card px-2 text-sm";

export function ManualEventForm({ options, scope, ai }: { options: Awaited<ReturnType<typeof eventOptions>>; scope: "admin" | "firm"; ai?: boolean }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof createScenario>>>();
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [hint, setHint] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const extrasRef = useRef<HTMLDetailsElement>(null);

  async function fillWithAi() {
    const form = formRef.current;
    if (!form) return;
    const field = (name: string) => form.elements.namedItem(name);
    const title = (field("title") as HTMLInputElement).value;
    const summary = (field("summary") as HTMLTextAreaElement).value;
    setReading(true);
    setHint("");
    try {
      const suggestion = await suggestScenario(scope, title, summary);
      if (!suggestion.ok) { setHint(suggestion.message); return; }
      const factorIds = suggestion.factors.flatMap((item) => options.factors.find((factor) => factor.slug === item.slug)?.id ?? []);
      const companyIds = suggestion.entities.flatMap((entity) => options.universe.find((item) =>
        (entity.nse_symbol && item.symbol === entity.nse_symbol.toUpperCase()) || item.name.toLowerCase() === entity.name.toLowerCase())?.id ?? []);
      const [primaryFactor, ...otherFactors] = factorIds;
      const [primaryCompany, ...otherCompanies] = companyIds;
      form.querySelector<HTMLSelectElement>("select[data-role=factor]")!.value = primaryFactor ?? "";
      form.querySelector<HTMLSelectElement>("select[data-role=company]")!.value = primaryCompany ?? "";
      for (const option of form.querySelector<HTMLSelectElement>("select[data-role=factors]")!.options) option.selected = otherFactors.includes(option.value);
      for (const option of form.querySelector<HTMLSelectElement>("select[data-role=companies]")!.options) option.selected = otherCompanies.includes(option.value);
      (field("direction") as HTMLSelectElement).value = suggestion.factors[0]?.direction ?? "uncertain";
      (field("severity") as HTMLSelectElement).value = String(suggestion.severity);
      if (extrasRef.current && (otherFactors.length || otherCompanies.length)) extrasRef.current.open = true;
      const picked = suggestion.factors.map((item) => options.factors.find((factor) => factor.slug === item.slug)?.name).filter(Boolean);
      setHint(picked.length || companyIds.length
        ? `Filled ${[...picked, ...companyIds.map((id) => options.universe.find((item) => item.id === id)?.name)].filter(Boolean).join(", ")}. Review before saving.`
        : "No matching factors found. Choose them below.");
    } catch {
      setHint("AI could not read this scenario. Choose factors below.");
    } finally {
      setReading(false);
    }
  }

  return <form ref={formRef} className="grid max-w-3xl gap-4 rounded-lg border bg-card p-5 sm:p-7" action={async (form) => {
    setBusy(true);
    try { setResult(await createScenario(scope, form)); }
    catch { setResult({ ok: false, message: "The scenario could not be saved. Try again." }); }
    finally { setBusy(false); }
  }}>
    <label className="grid gap-1 text-sm font-medium">Event title<Input name="title" placeholder="Brent crude up 9% on Middle East escalation" required minLength={4} maxLength={200} /></label>
    <label className="grid gap-1 text-sm font-medium">What happened<Textarea name="summary" required minLength={10} maxLength={1000} rows={4} /></label>
    {ai && <div className="flex flex-wrap items-center gap-3">
      <Button type="button" variant="outline" onClick={fillWithAi} disabled={reading}><Sparkles aria-hidden /> {reading ? "Reading scenario…" : "Fill factors with AI"}</Button>
      <p className="min-h-4 text-xs text-muted-foreground" role="status">{hint || "AI suggests factors, direction, severity and companies from the text."}</p>
    </div>}
    <label className="grid gap-1 text-sm font-medium">Source URL (optional)<Input name="sourceUrl" type="url" /></label>
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="grid gap-1 text-sm font-medium">Factor<select className={select} name="factorId" data-role="factor"><option value="">Choose a factor</option>
        {options.factors.map((factor) => <option key={factor.id} value={factor.id}>{factor.name}</option>)}</select></label>
      <label className="grid gap-1 text-sm font-medium">Direction<select className={select} name="direction" defaultValue="uncertain"><option value="up">Up</option><option value="down">Down</option><option value="uncertain">Uncertain</option></select></label>
      <label className="grid gap-1 text-sm font-medium">Severity<select className={select} name="severity" defaultValue="2"><option value="1">Low</option><option value="2">Moderate</option><option value="3">High</option></select></label>
    </div>
    <label className="grid gap-1 text-sm font-medium">Company (optional)<select className={select} name="instrumentId" data-role="company"><option value="">Choose a company</option>
      {options.universe.map((item) => <option key={item.id} value={item.id}>{item.name}{item.symbol ? ` · ${item.symbol}` : ""}</option>)}</select></label>
    <details ref={extrasRef} className="text-sm"><summary className="cursor-pointer text-brand">More factors or companies</summary>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <label className="grid min-w-0 gap-1 font-medium">Other factors<select multiple name="factorId" data-role="factors" size={4} className="min-w-0 rounded-lg border bg-card p-2">
          {options.factors.map((factor) => <option key={factor.id} value={factor.id}>{factor.name}</option>)}</select></label>
        <label className="grid min-w-0 gap-1 font-medium">Other companies<select multiple name="instrumentId" data-role="companies" size={4} className="min-w-0 rounded-lg border bg-card p-2">
          {options.universe.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      </div>
    </details>
    <div><Button type="submit" disabled={busy}>{busy ? "Saving scenario…" : "Create scenario"}</Button></div>
    {result && <p role={result.ok ? "status" : "alert"} className={`text-sm ${result.ok ? "text-brand" : "text-negative"}`}>{result.message}
      {result.ok && result.id && <> <Link href={`/app/events/${result.id}`} className="underline">View scenario</Link></>}
    </p>}
  </form>;
}
