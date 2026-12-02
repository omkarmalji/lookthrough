import { desc } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { jobRuns } from "@/lib/db/schema";
import { formatDateTime } from "@/lib/format/dates";
import { jobs } from "@/lib/jobs/registry";
import { PageHeading } from "@/components/page-heading";
import { JobButton } from "@/components/admin/job-button";

export const metadata = { title: "Admin jobs" };

export default async function AdminJobs() {
  await requireAdmin();
  const rows = await getDb().select().from(jobRuns).orderBy(desc(jobRuns.startedAt)).limit(30);
  return <>
    <PageHeading title="Jobs" description="Ingest source updates, classify events and refresh impact cards." aside={<JobButton job="run-all" primary />} />
    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" aria-label="Available jobs">
      {Object.entries(jobs).map(([key, job]) => <div className="flex flex-wrap items-start justify-between gap-2 rounded-lg border bg-card p-4" key={key}>
        <h2 className="text-sm font-medium">{job.label}</h2><JobButton job={key} />
      </div>)}
    </section>
    <section className="mt-6 rounded-lg border bg-card">
      <h2 className="p-4 font-serif text-2xl">Run history</h2>
      {rows.length ? <div className="overflow-auto" tabIndex={0} role="region" aria-label="Job history"><table className="w-full min-w-[580px] text-left text-sm">
        <thead className="border-y bg-muted text-xs text-muted-foreground"><tr><th scope="col" className="p-3">Job</th><th scope="col">Started (IST)</th><th scope="col">Status</th><th scope="col">Result</th></tr></thead>
        <tbody className="divide-y">{rows.map((item) => <tr key={item.id}><td className="p-3">{Object.hasOwn(jobs, item.job) ? jobs[item.job as keyof typeof jobs].label : item.job}</td>
          <td className="text-xs">{formatDateTime(item.startedAt)}</td><td className="capitalize">{item.status}</td>
          <td className="max-w-80 py-2 pr-2 text-xs text-muted-foreground">{item.error ?? (item.counts ? Object.entries(item.counts).map(([key, value]) => `${key}: ${String(value)}`).join(" · ") : "")}</td>
        </tr>)}</tbody>
      </table></div> : <p className="px-4 pb-4 text-sm text-muted-foreground">No jobs have run yet.</p>}
    </section>
  </>;
}
