"use client";

import { useState } from "react";
import { saveHoldingRoute } from "@/app/(app)/app/settings/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ESTIMATE_LABEL } from "@/lib/compliance/disclaimer";
import { formatDate } from "@/lib/format/dates";
import { formatInr, formatNumber, formatPct } from "@/lib/format/money";
import { holdingClock } from "@/lib/nri/clocks";
import { estimateUnlisted, type CapitalGainRule } from "@/lib/nri/tax";
import type { holdings } from "@/lib/db/schema";

export function NriPosition({ holding, rule, today, unlisted }: {
  holding: typeof holdings.$inferSelect; rule?: CapitalGainRule; today: string; unlisted: boolean;
}) {
  const [message, setMessage] = useState("");
  const [price, setPrice] = useState("");
  const [qty, setQty] = useState(holding.quantity?.toString() ?? "");
  const [shortRate, setShortRate] = useState("");
  const clock = holding.acquiredOn && rule ? holdingClock(holding.acquiredOn, today, rule.months) : null;
  const estimate = rule && holding.acquiredOn && holding.avgCost != null && Number(price) > 0 && Number(qty) > 0
    && (holding.quantity == null || Number(qty) <= holding.quantity)
    && (shortRate === "" || Number(shortRate) >= 0 && Number(shortRate) <= 100)
    ? estimateUnlisted({
      salePrice: Number(price), qty: Number(qty), avgCost: holding.avgCost, acquiredOn: holding.acquiredOn,
      asOf: today, rule, shortTermRate: shortRate === "" ? undefined : Number(shortRate),
    }) : null;

  return <div className="min-w-40">
    <p>{holding.nriRoute === "non_repatriable" ? "Non-repatriable" : holding.nriRoute === "repatriable" ? "Repatriable" : "Unspecified"}{holding.fundingAccount && ` · ${holding.fundingAccount}`}</p>
    {clock && <><p className="mt-1">{formatNumber(clock.daysHeld)} days held</p><p>{clock.isLongTerm ? "Long-term since" : "Long-term from"} {formatDate(clock.longTermFrom)}</p></>}
    <details className="mt-1"><summary className="cursor-pointer text-brand">Edit route and account</summary>
      <form className="mt-2 grid gap-2" action={async (form) => {
        try { setMessage((await saveHoldingRoute(form)).message); } catch { setMessage("Could not save the route."); }
      }}>
        <input type="hidden" name="id" value={holding.id} />
        <label className="grid gap-1">Route<select name="route" className="rounded-md border bg-card p-1" defaultValue={holding.nriRoute ?? ""}><option value="">Unspecified</option><option value="repatriable">Repatriable</option><option value="non_repatriable">Non-repatriable</option></select></label>
        <label className="grid gap-1">Funding account<select name="account" className="rounded-md border bg-card p-1" defaultValue={holding.fundingAccount ?? ""}><option value="">Unspecified</option><option>NRE</option><option>NRO</option><option>FCNR</option></select></label>
        <Button type="submit" size="sm" variant="outline">Save route</Button>
        {message && <p role="status">{message}</p>}
      </form>
    </details>
    {unlisted && <details className="mt-1"><summary className="cursor-pointer text-brand">Estimate sale tax</summary>
      {clock && holding.avgCost !== null ? <div className="mt-2 grid gap-2">
        <label className="grid gap-1">Sale price per share (INR)<Input type="number" min="0" step="any" value={price} onChange={(event) => setPrice(event.target.value)} /></label>
        <label className="grid gap-1">Shares to sell<Input type="number" min="0" max={holding.quantity ?? undefined} step="any" value={qty} onChange={(event) => setQty(event.target.value)} /></label>
        {!clock.isLongTerm && <label className="grid gap-1">Applicable short-term rate (%)<Input type="number" min="0" max="100" step="any" value={shortRate} onChange={(event) => setShortRate(event.target.value)} /></label>}
        {estimate && <p role="status">{estimate.isLongTerm ? "Long-term" : "Short-term"} {estimate.gain < 0 ? "loss" : "gain"} {formatInr(Math.abs(estimate.gain))}. {estimate.tax === null
          ? "Enter an applicable rate for a tax estimate." : `Indicative base tax ${formatInr(estimate.tax)}${estimate.rate === undefined ? "" : ` at ${formatPct(estimate.rate)}`}.`}</p>}
        <p>Before any surcharge, cess, or treaty adjustments. The buyer must deduct applicable TDS on amounts chargeable to tax.</p>
      </div> : <p className="mt-2">Add acquisition date and cost to estimate tax.</p>}
      <p className="mt-1 font-medium">{ESTIMATE_LABEL}</p>
    </details>}
  </div>;
}
