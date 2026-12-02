import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { llmAuditLog } from "@/lib/db/schema";
import { formatDateTime } from "@/lib/format/dates";
import { PageHeading } from "@/components/page-heading";
import { buttonVariants } from "@/components/ui/button";

export const metadata = { title: "Narrative audit" };

export default async function Audit({ searchParams }: PageProps<"/admin/audit">) {
  await requireAdmin();
  const { show } = await searchParams;
  const rows = await getDb().select().from(llmAuditLog).where(show === "blocked" ? eq(llmAuditLog.passed, false)
    : show === "fallback" ? eq(llmAuditLog.fallbackUsed, true) : undefined).orderBy(desc(llmAuditLog.createdAt)).limit(100);
  return <>
    <PageHeading title="Narrative audit" description="Compliance checks for generated text and template fallbacks." aside={<nav className="flex flex-wrap gap-1" aria-label="Audit filter">
      {["all", "blocked", "fallback"].map((value) => <Link key={value} href={`/admin/audit?show=${value}`} className={buttonVariants({
        variant: (show ?? "all") === value ? "secondary" : "ghost", className: "capitalize",
      })}>{value}</Link>)}
    </nav>} />
    {rows.length ? <div className="divide-y rounded-lg border bg-card">{rows.map((row) => <details key={row.id} className="p-4">
      <summary className="cursor-pointer text-sm">
        <span className="font-medium">{row.purpose.replaceAll("_", " ")}</span> <span className="text-muted-foreground">· {row.model} · {formatDateTime(row.createdAt)}</span>
        <span className={`ml-2 ${row.passed ? "text-brand" : "text-negative"}`}>{row.passed ? "Passed" : "Blocked"}{row.fallbackUsed ? " · Fallback" : ""}</span>
      </summary>
      <div className="mt-3"><p className="break-words text-xs text-muted-foreground">{row.promptVersion} · SHA-256 {row.inputHash}</p>
        {!!row.blockedTerms.length && <p className="mt-1 text-xs text-negative">{row.blockedTerms.join(", ")}</p>}
        <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md bg-muted p-3 text-xs">{JSON.stringify(row.output, null, 2)}</pre>
      </div>
    </details>)}</div> : <p className="text-sm text-muted-foreground">No checks match this filter.</p>}
  </>;
}
