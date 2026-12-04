import Link from "next/link";
import { ExposureBar } from "@/components/cards/exposure-bar";
import { EmptyState } from "@/components/page-heading";
import { buttonVariants } from "@/components/ui/button";
import { ExposureTreemap, type SectorEntry } from "@/components/charts/exposure-treemap";
import { LookthroughFlow } from "@/components/charts/lookthrough-flow";
import type { ExposureSummary } from "@/lib/engine/exposure";
import { buildFlow, sourceBreakdown } from "@/lib/engine/flow";
import { formatInr, formatInrShort, formatPct } from "@/lib/format/money";
import { stripDashes } from "@/lib/compliance/guard";

type EstimatedFund = { parentId: string; name: string; basis: string; valueInr: number };

const FACTORS_SHOWN = 10;
const COMPANIES_SHOWN = 10;
const ESTIMATES_SHOWN = 8;

const SECTIONS = [
  { id: "sectors", label: "Sectors" },
  { id: "flow", label: "Flow" },
  { id: "factors", label: "Factors" },
  { id: "concentrations", label: "Top companies" },
  { id: "estimates", label: "Estimates" },
] as const;

const card = "scroll-mt-20 min-w-0 rounded-lg border bg-card p-4 sm:p-5";

export function Exposure({ summary, estimated = [] }: { summary: ExposureSummary; estimated?: EstimatedFund[] }) {
  if (!summary.totalInr) return <EmptyState title="No exposure to show" description="Add holdings to see the underlying companies, sectors and factors." />;
  const tree: SectorEntry[] = summary.sectors.map((sector) => ({
    name: stripDashes(sector.key), size: sector.valueInr,
    children: sector.key === "Not broken down" ? summary.unmapped.map((item) => ({ name: stripDashes(item.name), size: item.valueInr }))
      : summary.companies.filter((item) => (item.sector ?? "Other") === sector.key).map((item) => ({ name: stripDashes(item.name), size: item.valueInr })),
  }));
  const bySector = buildFlow(summary, "sector");
  const byCompany = buildFlow(summary, "company");
  const pctOf = (value: number) => summary.totalInr ? (value / summary.totalInr) * 100 : 0;
  const estimates = [
    ...estimated.map((item) => ({ key: item.parentId, name: item.name, basis: item.basis, valueInr: item.valueInr })),
    ...summary.unmapped.map((item) => ({ key: item.parentId, name: item.name, basis: "", valueInr: item.valueInr })),
  ];
  const sections = SECTIONS.filter((section) => section.id !== "flow" || bySector.holdings.length > 1).filter((section) => section.id !== "estimates" || estimates.length);

  return <div className="grid gap-5">
    <nav aria-label="Exposure sections" className="sticky top-0 z-10 -mx-1 flex gap-1 overflow-x-auto rounded-lg border bg-card/95 p-1 backdrop-blur supports-backdrop-filter:bg-card/85">
      {sections.map((section) => <a key={section.id} href={`#${section.id}`} className="shrink-0 rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground">{section.label}</a>)}
    </nav>

    <section id="sectors" aria-labelledby="sector-exposure" className={card}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="sector-exposure" className="font-serif text-2xl">Sector and company exposure</h2>
        <p className="text-xs text-muted-foreground">Look-through value across {summary.sectors.length} sectors and {summary.companies.length} companies.</p>
      </div>
      <ExposureTreemap data={tree} />
    </section>

    {bySector.holdings.length > 1 && <section id="flow" aria-labelledby="lookthrough-flow" className={card}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="lookthrough-flow" className="font-serif text-2xl">Look-through flow</h2>
        <p className="text-xs text-muted-foreground">What is held on the left, what it adds up to on the right. Hover to trace a path.</p>
      </div>
      <p className="text-sm text-muted-foreground sm:hidden">Turn your phone sideways or use a wider screen to see the flow.</p>
      <div className="hidden overflow-x-auto sm:block"><div className="min-w-[760px]"><LookthroughFlow bySector={bySector} byCompany={byCompany} total={summary.totalInr} /></div></div>
    </section>}

    <section id="factors" aria-labelledby="factor-exposure" className={card}>
      <h2 id="factor-exposure" className="font-serif text-2xl">Factor exposure</h2>
      <p className="mb-2 mt-1 text-sm text-muted-foreground">Share of the portfolio in companies tagged as sensitive to each factor, split by the direction of that sensitivity.</p>
      {summary.factors.length ? <>
        <FactorList factors={summary.factors.slice(0, FACTORS_SHOWN)} />
        {summary.factors.length > FACTORS_SHOWN && <details className="group mt-2">
          <summary className="cursor-pointer text-sm font-medium text-brand group-open:mb-1">Show {summary.factors.length - FACTORS_SHOWN} more factors</summary>
          <FactorList factors={summary.factors.slice(FACTORS_SHOWN)} />
        </details>}
      </> : <p className="text-sm text-muted-foreground">No factor tags for the current holdings.</p>}
    </section>

    <section id="concentrations" aria-labelledby="concentrations-title" className={card}>
      <h2 id="concentrations-title" className="font-serif text-2xl">Top company concentrations</h2>
      <p className="mt-1 text-sm text-muted-foreground">Each company&apos;s total weight. The darker bar is held directly, the lighter bar is reached through funds.</p>
      <ul className="mt-3 divide-y">{summary.companies.slice(0, COMPANIES_SHOWN).map((company) => {
        const parts = sourceBreakdown(company);
        return <li key={company.instrumentId} className="py-2.5">
          <div className="flex items-baseline justify-between gap-3">
            <p className="font-medium">{stripDashes(company.name)}</p>
            <p className="num whitespace-nowrap" title={formatInr(company.valueInr)}>{formatPct(company.pct)}</p>
          </div>
          <div className="mt-1.5 flex h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <span className="bg-brand" style={{ width: `${(parts.directPct / Math.max(company.pct, 0.0001)) * 100}%` }} />
            <span className="bg-chart-3" style={{ width: `${(parts.fundsPct / Math.max(company.pct, 0.0001)) * 100}%` }} />
          </div>
          {parts.fundCount > 0 ? <details className="mt-1 text-xs text-muted-foreground">
            <summary className="cursor-pointer">
              {parts.directPct > 0 && <>Direct <span className="num">{formatPct(parts.directPct)}</span> · </>}
              Through {parts.fundCount} {parts.fundCount === 1 ? "fund" : "funds"} <span className="num">{formatPct(parts.fundsPct)}</span>
            </summary>
            <ul className="mt-1 grid gap-x-6 pl-4 sm:grid-cols-2">
              {parts.shown.map((fund) => <li key={fund.name} className="flex justify-between gap-2 py-0.5">
                <span className="truncate" title={stripDashes(fund.name)}>{stripDashes(fund.name)}{fund.estimated && " (estimated)"}</span>
                <span className="num whitespace-nowrap">{formatPct(fund.pct, 2)}</span>
              </li>)}
              {parts.hidden > 0 && <li className="py-0.5">{parts.hidden} more under 0.05% each</li>}
            </ul>
          </details> : <p className="mt-1 text-xs text-muted-foreground">Held directly</p>}
        </li>;
      })}</ul>
    </section>

    {estimates.length > 0 && <section id="estimates" aria-labelledby="estimates-title" className={card}>
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="estimates-title" className="font-serif text-2xl">Estimated look-through</h2>
        <Link href="/app/import#manual" className={buttonVariants({ variant: "outline" })}>Add constituents</Link>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{estimates.length} funds have no disclosed portfolio here yet ({formatPct(pctOf(estimates.reduce((sum, item) => sum + item.valueInr, 0)))} of the portfolio), so their holdings are estimated from the index they track, their category benchmark or their asset class. Index weights use full market capitalisation. Add the fund&apos;s monthly portfolio to replace an estimate.</p>
      <EstimateList items={estimates.slice(0, ESTIMATES_SHOWN)} pctOf={pctOf} />
      {estimates.length > ESTIMATES_SHOWN && <details className="group">
        <summary className="cursor-pointer pt-2 text-sm font-medium text-brand">Show {estimates.length - ESTIMATES_SHOWN} more funds</summary>
        <EstimateList items={estimates.slice(ESTIMATES_SHOWN)} pctOf={pctOf} />
      </details>}
    </section>}
  </div>;
}

function FactorList({ factors }: { factors: ExposureSummary["factors"] }) {
  return <ul className="grid gap-x-10 md:grid-cols-2">{factors.map((factor) => <li key={factor.factorId} className="border-b py-2.5">
    <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm"><span>{stripDashes(factor.name)} {factor.unreviewedInr > 0 && <span className="text-xs text-caution">Unreviewed</span>}</span>
      <span className="num whitespace-nowrap" title={formatInr(factor.totalInr)}>{formatInrShort(factor.totalInr)} · {formatPct(factor.totalPct)}</span>
    </div>
    <ExposureBar className="mt-2" value={factor.totalPct} />
    <p className="mt-1 text-xs text-muted-foreground">Positive {formatPct(factor.positivePct)} · Negative {formatPct(factor.negativePct)} · Mixed {formatPct(factor.mixedPct)}</p>
  </li>)}</ul>;
}

function EstimateList({ items, pctOf }: { items: { key: string; name: string; basis: string; valueInr: number }[]; pctOf: (value: number) => number }) {
  return <ul className="mt-3 grid gap-x-10 divide-y md:grid-cols-2 md:divide-y-0">{items.map((item) => <li key={item.key} className="flex justify-between gap-3 border-b py-2 text-sm">
    <span className="min-w-0"><Link href={`/app/import?parent=${item.key}#manual`} className="block truncate text-brand hover:underline" title={stripDashes(item.name)}>{stripDashes(item.name)}</Link>
      {item.basis && <span className="block text-xs text-muted-foreground">{stripDashes(item.basis)}</span>}</span>
    <span className="num whitespace-nowrap" title={formatInr(item.valueInr)}>{formatInrShort(item.valueInr)} · {formatPct(pctOf(item.valueInr))}</span>
  </li>)}</ul>;
}
