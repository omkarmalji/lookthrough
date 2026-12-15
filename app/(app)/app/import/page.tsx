import { requireWorkspace } from "@/lib/auth/session";
import { importTargets } from "@/lib/db/queries/imports";
import { istDateString } from "@/lib/format/dates";
import { PageHeading } from "@/components/page-heading";
import { ImportCsv } from "@/components/imports/import-csv";
import { ImportManual } from "@/components/imports/import-manual";
import { isSampleWorkspace } from "@/lib/auth/demo";

export const metadata = { title: "Import holdings" };

export default async function ImportPage({ searchParams }: PageProps<"/app/import">) {
  const workspace = await requireWorkspace();
  const { parent } = await searchParams;
  const { people, parents } = await importTargets(workspace);
  const firm = workspace.org.type !== "individual";
  return <>
    <PageHeading title="Import holdings" description="Add positions from a broker file or enter a statement manually." />
    {isSampleWorkspace(workspace.org) && (
      <p className="mb-4 rounded-md border bg-brand-soft px-3 py-2 text-sm">This is a shared sample workspace. You can review a file to see how matching works; saving is switched off.</p>
    )}
    <div className="space-y-5">
      <ImportCsv firm={firm} clients={people.map(({ id, name }) => ({ id, name }))} />
      <ImportManual people={people} parents={parents} firm={firm} today={istDateString()} parentId={typeof parent === "string" ? parent : undefined} />
    </div>
  </>;
}
