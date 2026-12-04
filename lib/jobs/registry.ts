import { and, desc, eq, gte, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { jobRuns } from "@/lib/db/schema";
import { ingestSources } from "@/lib/ingestion/dedupe";
import { bse } from "@/lib/ingestion/sources/bse";
import { gdelt } from "@/lib/ingestion/sources/gdelt";
import { nse, publishers, rbiNotifications, rbiPress, sebi } from "@/lib/ingestion/sources/rss";
import { googleNews } from "@/lib/ingestion/sources/google-news";
import { classifyEvents, suggestTags } from "./classify-events";
import { ingestMacro } from "./ingest-macro";
import { matchEvents } from "./match-events";
import { refreshAmfi, refreshYahoo } from "./prices";
import { refreshDemoDates } from "./refresh-demo";
import { syncInstruments } from "./sync-instruments";
import { syncIndices } from "./sync-indices";

export const jobs = {
  "refresh-demo": { label: "Roll sample data to today", run: refreshDemoDates, schedule: "45 0 * * *" },
  "ingest-filings": { label: "Exchange filings", run: () => ingestSources([nse, bse]), schedule: "*/15 9-17 * * 1-5" },
  "ingest-regulators": { label: "SEBI and RBI", run: () => ingestSources([sebi, rbiPress, rbiNotifications]), schedule: "0 * * * *" },
  "ingest-macro": { label: "Macro observations", run: ingestMacro, schedule: "0 7 * * *" },
  "ingest-news": { label: "Business and global news", run: () => ingestSources([...publishers, gdelt]), schedule: "*/30 * * * *" },
  "ingest-company-news": { label: "News on held companies", run: () => ingestSources([googleNews]), schedule: "20 */4 * * *" },
  "sync-instruments": { label: "NSE and AMFI instrument lists", run: syncInstruments, schedule: "30 6 * * 0" },
  "sync-indices": { label: "NSE index weights and fund estimates", run: syncIndices, schedule: "0 7 * * 0" },
  "prices-amfi": { label: "AMFI fund NAVs", run: refreshAmfi, schedule: "10 21 * * *" },
  "prices-yahoo": { label: "Prototype NSE closes", run: refreshYahoo, schedule: "0 7 * * 1-6" },
  "classify-events": { label: "Classify events", run: classifyEvents, schedule: "4,19,34,49 * * * *" },
  "suggest-tags": { label: "Suggest factor tags", run: () => suggestTags(), schedule: "12 7 * * *" },
  "match-events": { label: "Match and refresh cards", run: matchEvents, schedule: "9,24,39,54 * * * *" },
} satisfies Record<string, { label: string; run: () => Promise<object>; schedule: string }>;

export type JobName = keyof typeof jobs | "run-all";

export function isJobName(value: string): value is JobName {
  return value === "run-all" || Object.hasOwn(jobs, value);
}

export async function runJob(name: JobName): Promise<{ status: string; counts?: Record<string, unknown> }> {
  const db = getDb();
  const run = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`lookthrough-job:${name}`}))`);
    const now = Date.now();
    const recent = await tx.query.jobRuns.findFirst({
      where: and(eq(jobRuns.job, name), gte(jobRuns.startedAt, new Date(now - 3 * 60 * 60_000))),
      orderBy: desc(jobRuns.startedAt),
    });
    if (recent?.status === "running") return null;
    if (name === "ingest-filings" && recent && now - recent.startedAt.valueOf() < 15 * 60_000) return null;
    const [row] = await tx.insert(jobRuns).values({ job: name }).returning({ id: jobRuns.id });
    return row;
  });
  if (!run) return { status: "recent" };

  try {
    let counts: Record<string, unknown>;
    let partial = false;
    if (name === "run-all") {
      counts = {};
      for (const child of Object.keys(jobs) as Exclude<JobName, "run-all">[]) {
        const result = await runJob(child);
        counts[child] = result.status;
        if (result.status === "failed" || result.status === "partial") partial = true;
      }
    } else {
      counts = { ...await jobs[name].run() };
      partial = (Array.isArray(counts.failures) && counts.failures.length > 0) || Number(counts.failed ?? 0) > 0;
    }
    const status = partial ? "partial" : "completed";
    await db.update(jobRuns).set({ status, counts, finishedAt: new Date() }).where(eq(jobRuns.id, run.id));
    return { status, counts };
  } catch {
    await db.update(jobRuns).set({ status: "failed", error: "Job could not complete. Check the data source and retry.", finishedAt: new Date() }).where(eq(jobRuns.id, run.id));
    return { status: "failed" };
  }
}
