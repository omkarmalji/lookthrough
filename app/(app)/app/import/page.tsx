import { requireWorkspace } from "@/lib/auth/session";
import { importTargets } from "@/lib/db/queries/imports";
import { istDateString } from "@/lib/format/dates";
import { PageHeading } from "@/components/page-heading";
import { ImportCsv } from "@/components/imports/import-csv";
import { ImportManual } from "@/components/imports/import-manual";
import { publicDemoEnabled } from "@/lib/auth/demo";

export const metadata = { title: "Import holdings" };

export default async function ImportPage({ searchParams }: PageProps<"/app/import">) {
  const workspace = await requireWorkspace();
  const { parent } = await searchParams;
  const { people, parents } = await importTargets(workspace);
  const firm = workspace.org.type !== "individual";
  return <>
    <PageHeading title="Import holdings" description="Add positions from a broker file or enter a statement manually." />
    {workspace.org.isDemo && publicDemoEnabled() && (
      <p className="mb-4 text-sm text-muted-foreground">This demo workspace is shared. Import sample holdings only.</p>
    )}
    <div className="space-y-5">
      <ImportCsv firm={firm} clients={people.map(({ id, name }) => ({ id, name }))} />
      <ImportManual people={people} parents={parents} firm={firm} today={istDateString()} parentId={typeof parent === "string" ? parent : undefined} />
    </div>
  </>;
}
