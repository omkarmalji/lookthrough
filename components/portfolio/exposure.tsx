import Link from "next/link";
import { ExposureBar } from "@/components/cards/exposure-bar";
import { EmptyState } from "@/components/page-heading";
import { buttonVariants } from "@/components/ui/button";
import { ExposureTreemap } from "@/components/charts/exposure-treemap";
import { LookthroughFlow, type FlowLink } from "@/components/charts/lookthrough-flow";
import type { ExposureSummary } from "@/lib/engine/exposure";
import { formatInr, formatInrShort, formatPct } from "@/lib/format/money";
import { stripDashes } from "@/lib/compliance/guard";

type EstimatedFund = { parentId: string; name: string; basis: string; valueInr: number };

export function Exposure({ summary, estimated = [] }: { summary: ExposureSummary; estimated?: EstimatedFund[] }) {
  if (!summary.totalInr) return <EmptyState title="No exposure to show" description="Add holdings to see the underlying companies, sectors and factors." />;
  const tree = summary.sectors.map((sector) => ({
    name: sector.key, size: sector.valueInr,
    children: sector.key === "Not broken down" ? summary.unmapped.map((item) => ({ name: item.name, size: item.valueInr }))
      : summary.companies.filter((item) => (item.sector ?? "Other") === sector.key).map((item) => ({ name: item.name, size: item.valueInr })),
  }));
  const flow = lookthroughLinks(summary);
  return <div className="grid gap-5 xl:grid-cols-2">
    <section aria-labelledby="sector-exposure" className="min-w-0 rounded-lg border bg-card p-4 sm:p-5 xl:col-span-2">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="sector-exposure" className="font-serif text-2xl">Sector and company exposure</h2>
        <p className="text-xs text-muted-foreground">Look-through value. Select a sector to zoom in.</p>
      </div>
      <ExposureTreemap data={tree} />
      <details className="mt-3 border-t pt-3 text-sm">
        <summary className="cursor-pointer font-medium text-brand">View sector and company data</summary>
        <table className="mt-2 w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground"><tr><th scope="col">Sector</th><th scope="col" className="text-right">Exposure</th></tr></thead>
          <tbody className="divide-y">{summary.sectors.map((item) => <tr key={item.key}>
            <td className="py-2"><details><summary className="cursor-pointer">{stripDashes(item.key)}</summary>
              <ul className="mt-1 divide-y pl-3 pr-2 text-xs text-muted-foreground">{tree.find((group) => group.name === item.key)?.children.map((company, i) => <li key={i} className="py-1">
                {stripDashes(company.name)} <span className="num" title={formatInr(company.size)}>{formatInrShort(company.size)}</span>
              </li>)}</ul></details></td><td className="num whitespace-nowrap text-right" title={formatInr(item.valueInr)}>{formatInrShort(item.valueInr)} · {formatPct(item.pct)}</td>
          </tr>)}</tbody>
        </table>
      </details>
    </section>
    {flow.holdings.length > 1 && <section aria-labelledby="lookthrough-flow" className="min-w-0 rounded-lg border bg-card p-4 sm:p-5 xl:col-span-2">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="lookthrough-flow" className="font-serif text-2xl">Look-through flow</h2>
        <p className="text-xs text-muted-foreground">What is held on the left, the companies it adds up to on the right. Hover to trace a path.</p>
      </div>
      <p className="text-sm text-muted-foreground sm:hidden">Turn your phone sideways or use a wider screen to see the flow.</p>
      <div className="hidden overflow-x-auto sm:block"><div className="min-w-[760px]"><LookthroughFlow links={flow.links} total={summary.totalInr} holdings={flow.holdings} /></div></div>
    </section>}
    <section className="rounded-lg border bg-card p-4 sm:p-5 xl:col-span-2">
      <h2 className="font-serif text-2xl">Factor exposure</h2>
      <p className="mb-2 mt-1 text-sm text-muted-foreground">Share of the portfolio in companies tagged as sensitive to each factor, split by the direction of that sensitivity.</p>
      {summary.factors.length ? <ul className="grid gap-x-10 md:grid-cols-2">{summary.factors.map((factor) => <li key={factor.factorId} className="border-b py-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm"><span>{stripDashes(factor.name)} {factor.unreviewedInr > 0 && <span className="text-xs text-caution">Unreviewed</span>}</span>
          <span className="num whitespace-nowrap" title={formatInr(factor.totalInr)}>{formatInrShort(factor.totalInr)} · {formatPct(factor.totalPct)}</span>
        </div>
        <ExposureBar className="mt-2" value={factor.totalPct} />
        <p className="mt-1 text-xs text-muted-foreground">Positive {formatPct(factor.positivePct)} · Negative {formatPct(factor.negativePct)} · Mixed {formatPct(factor.mixedPct)}</p>
      </li>)}</ul> : <p className="text-sm text-muted-foreground">No factor tags for the current holdings.</p>}
    </section>
    <section className="rounded-lg border bg-card p-4 sm:p-5 xl:col-span-2">
      <h2 className="font-serif text-2xl">Top company concentrations</h2>
      <table className="mt-3 w-full text-left text-sm">
        <thead className="text-xs text-muted-foreground"><tr><th scope="col" className="py-2">Company and source breakdown</th><th scope="col" className="text-right">Total weight</th></tr></thead>
        <tbody className="divide-y">{summary.companies.slice(0, 10).map((company) => <tr key={company.instrumentId}>
          <td className="py-3 pr-2"><p className="font-medium">{stripDashes(company.name)}</p>
            <p className="mt-1 text-xs text-muted-foreground">{company.sources.map((item) => `${stripDashes(item.via)} ${formatPct(item.pct)}`).join(" · ")}</p>
          </td><td className="num text-right" title={formatInr(company.valueInr)}>{formatPct(company.pct)}</td>
        </tr>)}</tbody>
      </table>
    </section>
    {(estimated.length > 0 || summary.unmapped.length > 0) && <section className="rounded-lg border bg-card p-4 sm:p-5 xl:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-serif text-2xl">Estimated look-through</h2>
        <Link href="/app/import#manual" className={buttonVariants({ variant: "outline" })}>Add constituents</Link>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">These funds have no disclosed portfolio here yet, so their holdings are estimated from the index they track, their category benchmark or their asset class. Index weights use full market capitalisation. Add the fund&apos;s monthly portfolio to replace an estimate.</p>
      <ul className="mt-3 divide-y">{estimated.map((item) => <li key={item.parentId} className="flex justify-between gap-3 py-2 text-sm">
        <span><Link href={`/app/import?parent=${item.parentId}#manual`} className="text-brand hover:underline">{stripDashes(item.name)}</Link>
          <span className="block text-xs text-muted-foreground">{stripDashes(item.basis)}</span></span>
        <span className="num whitespace-nowrap" title={formatInr(item.valueInr)}>{formatInrShort(item.valueInr)} · {formatPct(summary.totalInr ? (item.valueInr / summary.totalInr) * 100 : 0)}</span>
      </li>)}
      {summary.unmapped.map((item) => <li key={item.parentId} className="flex justify-between gap-2 py-2 text-sm"><Link href={`/app/import?parent=${item.parentId}#manual`} className="text-brand hover:underline">{stripDashes(item.name)}</Link><span className="num whitespace-nowrap" title={formatInr(item.valueInr)}>{formatInrShort(item.valueInr)} · {formatPct(item.pct)}</span></li>)}</ul>
    </section>}
  </div>;
}

const TOP_COMPANIES = 12;

/** Links from each holding (direct shares, funds, PMS, AIF) to its top underlying companies. */
function lookthroughLinks(summary: ExposureSummary): { links: FlowLink[]; holdings: string[] } {
  // Group by what is actually held: the first step of a path such as "Fund > NIFTY 500 index (estimated weights)".
  const holdingName = (via: string) => via === "Direct" ? "Direct shares" : stripDashes(via.split(" > ")[0]);
  const top = summary.companies.slice(0, TOP_COMPANIES);
  const sums = new Map<string, number>();
  const add = (source: string, target: string, value: number) => {
    if (value <= 0) return;
    const key = JSON.stringify([source, target]);
    sums.set(key, (sums.get(key) ?? 0) + value);
  };
  for (const [i, company] of summary.companies.entries()) {
    for (const source of company.sources) add(holdingName(source.via), i < TOP_COMPANIES ? stripDashes(company.name) : "Other companies", source.valueInr);
  }
  for (const item of summary.unmapped) add(holdingName(item.name.replace(/^Not broken down \((.+)\)$/, "$1")), "Not disclosed", item.valueInr);
  const links = [...sums].map(([key, value]) => {
    const [source, target] = JSON.parse(key) as [string, string];
    return { source, target, value };
  });
  const companyNames = new Set([...top.map((company) => stripDashes(company.name)), "Other companies", "Not disclosed"]);
  const holdings = [...new Set(links.map((link) => link.source))].filter((name) => !companyNames.has(name));
  return { links: links.filter((link) => !companyNames.has(link.source)), holdings };
}
