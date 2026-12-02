import { requireAdmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { factorCategory, factors } from "@/lib/db/schema";
import { PageHeading } from "@/components/page-heading";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { saveFactor } from "../reference-actions";

export const metadata = { title: "Factor taxonomy" };

function FactorForm({ factor }: { factor?: typeof factors.$inferSelect }) {
  return <form action={saveFactor} className="grid gap-3">
    {factor && <input type="hidden" name="id" value={factor.id} />}
    <div className="grid gap-3 sm:grid-cols-3">
      <label className="grid gap-1 text-sm font-medium">Name<Input name="name" defaultValue={factor?.name} required maxLength={100} /></label>
      <label className="grid gap-1 text-sm font-medium">Slug<Input name="slug" defaultValue={factor?.slug} required maxLength={61} pattern="[a-z][a-z0-9_]{2,60}" /></label>
      <label className="grid gap-1 text-sm font-medium">Category<select name="category" className="h-8 rounded-md border bg-card px-2 text-sm" defaultValue={factor?.category}>
        {factorCategory.enumValues.map((category) => <option key={category} value={category}>{category.replaceAll("_", " ")}</option>)}
      </select></label>
    </div>
    <label className="grid gap-1 text-sm font-medium">Description<Textarea name="description" defaultValue={factor?.description} required maxLength={400} /></label>
    <div><Button type="submit" variant={factor ? "outline" : "default"}>{factor ? "Save factor" : "Create factor"}</Button></div>
  </form>;
}

export default async function FactorAdmin({ searchParams }: PageProps<"/admin/factors">) {
  await requireAdmin();
  const [{ saved, error }, list] = await Promise.all([searchParams, getDb().select().from(factors).orderBy(factors.name)]);
  return <>
    <PageHeading title="Factors" description="Manage the taxonomy used for exposure tagging and event classification." />
    {saved && <p className="mb-3 text-sm text-brand" role="status">Factor saved.</p>}{error && <p className="mb-3 text-sm text-negative" role="alert">Check the fields and use a unique slug.</p>}
    <details className="mb-5 rounded-lg border bg-card p-4"><summary className="cursor-pointer font-medium">Create a factor</summary><div className="mt-4"><FactorForm /></div></details>
    <div className="divide-y rounded-lg border bg-card">{list.map((factor) => <details key={factor.id} className="p-4">
      <summary className="cursor-pointer text-sm font-medium">{factor.name} <span className="ml-2 text-xs font-normal text-muted-foreground">{factor.slug}</span></summary>
      <div className="mt-3"><FactorForm factor={factor} /></div>
    </details>)}</div>
  </>;
}
