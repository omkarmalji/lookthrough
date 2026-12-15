"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { PrototypePrices } from "@/components/prototype-prices";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format/dates";
import { formatInr, formatInrShort, formatPct } from "@/lib/format/money";
import { cn } from "@/lib/utils";

export type HoldingRow = {
  id: string; name: string; type: string; typeLabel: string; account: string;
  asOf: string; valueInr: number; pct: number; notes: string[]; extra?: React.ReactNode;
  quoteSymbol?: string; quoteSettingsHref?: string;
};

type Sort = "value" | "name" | "asOf";
const PREVIEW = 10;

/**
 * Every holding in one place without a 16,000 pixel page: filter by account and
 * asset class, search by name, and each class shows its largest ten until expanded.
 * Totals in the chips always follow the current account and search filter.
 */
export function HoldingsTable({ rows, nri }: { rows: HoldingRow[]; nri: boolean }) {
  const [query, setQuery] = useState("");
  const [account, setAccount] = useState("");
  const [type, setType] = useState("");
  const [sort, setSort] = useState<Sort>("value");
  const [open, setOpen] = useState<Set<string>>(new Set());

  const accounts = useMemo(() => [...groupBy(rows, (row) => row.account)]
    .map(([name, group]) => ({ name, count: group.length, total: group.reduce((sum, row) => sum + row.valueInr, 0) }))
    .sort((a, b) => b.total - a.total), [rows]);

  const needle = query.trim().toLowerCase();
  const filtered = useMemo(() => rows.filter((row) => (!account || row.account === account) && (!needle || row.name.toLowerCase().includes(needle)))
    .sort((a, b) => sort === "name" ? a.name.localeCompare(b.name) : sort === "asOf" ? b.asOf.localeCompare(a.asOf) || b.valueInr - a.valueInr : b.valueInr - a.valueInr),
  [rows, account, needle, sort]);

  const classes = useMemo(() => [...groupBy(filtered, (row) => row.type)]
    .map(([key, group]) => ({ key, label: group[0].typeLabel, rows: group, total: group.reduce((sum, row) => sum + row.valueInr, 0) }))
    .sort((a, b) => b.total - a.total), [filtered]);
  const shown = type ? classes.filter((group) => group.key === type) : classes;
  const filteredTotal = filtered.reduce((sum, row) => sum + row.valueInr, 0);
  const searching = Boolean(needle);

  const toggle = (key: string) => setOpen((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key); else next.add(key);
    return next;
  });

  return <div>
    <div className="sticky top-0 z-10 -mx-1 mb-4 rounded-lg border bg-card/95 p-3 backdrop-blur supports-backdrop-filter:bg-card/85 sm:p-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className="grid min-w-48 flex-1 gap-1 text-xs font-medium">Search holdings
          <span className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" aria-hidden />
            <Input className="h-9 pl-8" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="HDFC, gold, Nifty" maxLength={80} />
          </span>
        </label>
        {accounts.length > 1 && <label className="grid gap-1 text-xs font-medium">Account
          <select value={account} onChange={(event) => setAccount(event.target.value)} className="h-9 max-w-64 rounded-lg border border-input bg-card px-2 text-sm">
            <option value="">All accounts ({rows.length})</option>
            {accounts.map((item) => <option key={item.name} value={item.name}>{item.name} ({item.count}, {formatInrShort(item.total)})</option>)}
          </select>
        </label>}
        <label className="grid gap-1 text-xs font-medium">Sort
          <select value={sort} onChange={(event) => setSort(event.target.value as Sort)} className="h-9 rounded-lg border border-input bg-card px-2 text-sm">
            <option value="value">Largest first</option><option value="name">Name</option><option value="asOf">Latest statement</option>
          </select>
        </label>
        {(query || account || type) && <Button variant="ghost" className="h-9" onClick={() => { setQuery(""); setAccount(""); setType(""); }}><X aria-hidden /> Clear</Button>}
      </div>
      <div role="group" aria-label="Asset class" className="mt-3 flex gap-1.5 overflow-x-auto pb-0.5">
        <Chip active={!type} onClick={() => setType("")} label="All" count={filtered.length} total={filteredTotal} />
        {classes.map((group) => <Chip key={group.key} active={type === group.key} onClick={() => setType(type === group.key ? "" : group.key)}
          label={group.label} count={group.rows.length} total={group.total} />)}
      </div>
    </div>

    {!shown.length && <p className="rounded-lg border bg-card px-5 py-8 text-sm text-muted-foreground">No holdings match. Clear the filters to see everything.</p>}
    <div className="space-y-4">
      {shown.map((group) => {
        const expanded = searching || Boolean(type) || open.has(group.key) || group.rows.length <= PREVIEW + 2;
        const visible = expanded ? group.rows : group.rows.slice(0, PREVIEW);
        return <section key={group.key} aria-labelledby={`class-${group.key}`} className="overflow-hidden rounded-lg border bg-card">
          <div className="flex flex-wrap items-baseline justify-between gap-3 px-4 pt-4 sm:px-5">
            <h2 id={`class-${group.key}`} className="font-serif text-2xl">{group.label} <span className="num align-middle text-sm text-muted-foreground">{group.rows.length}</span></h2>
            <p className="num text-sm" title={formatInr(group.total)}>{formatInrShort(group.total)}</p>
          </div>
          <div className="overflow-x-auto px-4 pb-2 sm:px-5" tabIndex={0} role="region" aria-label={group.label}>
            <table className="mt-2 w-full min-w-[620px] table-fixed text-left text-sm">
              <thead className="text-xs text-muted-foreground"><tr>
                <th scope="col" className="py-2">Holding</th><th scope="col" className="w-44 py-2 pl-3">Account</th><th scope="col" className="w-28 py-2 pl-3">As of</th>
                {nri && <th scope="col" className="w-72 py-2 pl-3">NRI route</th>}
                <th scope="col" className="w-24 py-2 pl-3 text-right">Value</th><th scope="col" className="w-16 py-2 pl-3 text-right">Weight</th>
              </tr></thead>
              <tbody className="divide-y">{visible.map((row) => <tr key={row.id} className="align-top">
                <td className="py-2 break-words"><span className="font-medium">{row.name}</span>
                  {(row.quoteSymbol || row.quoteSettingsHref) && <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                    {row.quoteSymbol && <PrototypePrices symbol={row.quoteSymbol} />}
                    {row.quoteSettingsHref && <Link href={row.quoteSettingsHref} className="text-xs text-brand hover:underline"
                      aria-label={`Quote settings for ${row.name}`}>Quote settings</Link>}
                  </div>}
                  {row.notes.map((note, i) => <span key={i} className="mt-0.5 block text-xs text-muted-foreground">{note}</span>)}</td>
                <td className="truncate py-2 pl-3 text-xs text-muted-foreground" title={row.account}>{row.account}</td>
                <td className="whitespace-nowrap py-2 pl-3 text-xs text-muted-foreground">{formatDate(row.asOf)}</td>
                {nri && <td className="py-2 pl-3 text-xs text-muted-foreground">{row.extra}</td>}
                <td className="num whitespace-nowrap py-2 pl-3 text-right" title={formatInr(row.valueInr)}>{formatInrShort(row.valueInr)}</td>
                <td className="num whitespace-nowrap py-2 pl-3 text-right text-xs text-muted-foreground">{formatPct(row.pct)}</td>
              </tr>)}</tbody>
            </table>
          </div>
          {!searching && !type && group.rows.length > PREVIEW + 2 && <div className="border-t px-4 py-2 sm:px-5">
            <Button variant="ghost" size="sm" onClick={() => toggle(group.key)} aria-expanded={open.has(group.key)}>
              {open.has(group.key) ? "Show the largest ten" : `Show all ${group.rows.length} ${group.label.toLowerCase()}`}
            </Button>
          </div>}
        </section>;
      })}
    </div>
  </div>;
}

/** Map.groupBy needs Safari 17.4; this keeps older iPads working. */
function groupBy<T>(items: T[], key: (item: T) => string) {
  return items.reduce((map, item) => map.set(key(item), [...(map.get(key(item)) ?? []), item]), new Map<string, T[]>());
}

function Chip({ active, onClick, label, count, total }: { active: boolean; onClick: () => void; label: string; count: number; total: number }) {
  return <button type="button" onClick={onClick} aria-pressed={active}
    className={cn("flex shrink-0 items-baseline gap-1.5 rounded-md border px-2.5 py-1.5 text-xs hover:bg-accent", active && "border-brand bg-brand-soft text-brand")}>
    <span className="font-medium">{label}</span><span className="num text-muted-foreground">{count}</span><span className="num">{formatInrShort(total)}</span>
  </button>;
}
