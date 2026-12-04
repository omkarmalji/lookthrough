import { and, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { holdings, instrumentConstituents, instruments } from "@/lib/db/schema";
import { requireAdmin } from "@/lib/auth/session";
import { assetLabels } from "@/lib/format/asset-labels";
import { istDateString } from "@/lib/format/dates";
import { PageHeading } from "@/components/page-heading";
import { DisclosureUpload } from "@/components/admin/disclosure-upload";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addInstrument } from "../reference-actions";

export const metadata = { title: "Instrument manager" };

export default async function Instruments({ searchParams }: PageProps<"/admin/instruments">) {
  await requireAdmin();
  const { saved, error, q } = await searchParams;
  const db = getDb();
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const match = `%${search.replace(/[\\%_]/g, "\\$&")}%`;
  const [rows, assetList] = await Promise.all([
    db.select().from(instruments).where(and(isNull(instruments.ownerOrgId), eq(instruments.synthetic, false), search ? or(
      ilike(instruments.name, match), ilike(instruments.isin, match), ilike(instruments.nseSymbol, match), ilike(instruments.amfiCode, match),
    ) : undefined)).orderBy(instruments.name).limit(150),
    // Every AMFI scheme is in the master; offer the funds clients hold or that already have a disclosure.
    db.query.instruments.findMany({ where: (item, { eq }) => and(eq(item.type, "mf"), isNull(item.ownerOrgId), or(
      sql`exists (select 1 from ${holdings} h where h.instrument_id = ${item.id})`,
      sql`exists (select 1 from ${instrumentConstituents} c where c.parent_instrument_id = ${item.id})`,
    )), orderBy: instruments.name, limit: 1000 }),
  ]);
  return <>
    <PageHeading title="Instruments" description="Shared security identifiers and mutual fund disclosures." />
    {saved && <p className="mb-3 text-sm text-brand" role="status">Instrument saved.</p>}{error && <p className="mb-3 text-sm text-negative" role="alert">Check the instrument details and use a unique ISIN.</p>}
    <details className="mb-4 rounded-lg border bg-card p-4"><summary className="cursor-pointer font-medium">Add an instrument</summary>
      <form action={addInstrument} className="mt-4 grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-sm font-medium">Name<Input name="name" required maxLength={160} /></label>
        <label className="grid gap-1 text-sm font-medium">Asset type<select name="type" className="h-8 rounded-md border bg-card px-2">
          {Object.entries(assetLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        {[["isin","ISIN"],["nseSymbol","NSE symbol"],["bseCode","BSE code"],["amfiCode","AMFI code"],["sector","Sector"],["industry","Industry"]].map(([key, label]) => <label className="grid gap-1 text-sm font-medium" key={key}>{label}<Input name={key} maxLength={100} /></label>)}
        <div><Button type="submit">Save instrument</Button></div>
      </form>
    </details>
    <DisclosureUpload funds={assetList.map(({ id, name }) => ({ id, name }))} today={istDateString()} />
    <form className="mb-3 mt-5 flex items-end gap-2">
      <label className="grid max-w-sm flex-1 gap-1 text-sm font-medium">Search instruments<Input name="q" defaultValue={search} maxLength={100} /></label>
      <Button type="submit" variant="outline">Search</Button>
    </form>
    <ul className="divide-y rounded-lg border bg-card">{rows.map((item) => <li className="flex flex-wrap justify-between gap-2 p-3 text-sm" key={item.id}>
      <span>{item.name} <span className="text-xs text-muted-foreground">· {assetLabels[item.type]}</span></span>
      <span className="num text-xs text-muted-foreground">{[item.nseSymbol, item.isin, item.amfiCode].filter(Boolean).join(" · ") || "No identifiers"}</span>
    </li>)}</ul>
  </>;
}
