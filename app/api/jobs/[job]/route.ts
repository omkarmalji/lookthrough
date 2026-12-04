import { timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { isJobName, runJob } from "@/lib/jobs/registry";

// Index sync and the news cycle can run for a few minutes.
export const maxDuration = 300;

function authorized(request: Request, expected: string | undefined) {
  const authorization = request.headers.get("authorization");
  const supplied = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
  const token = Buffer.from(supplied);
  return Boolean(expected) && expected !== "change-me" && token.length === Buffer.byteLength(expected!) && timingSafeEqual(token, Buffer.from(expected!));
}

const CRON_JOBS = new Set(["refresh-demo", "sync-instruments", "sync-indices"] as const);

/** Vercel Cron calls GET with CRON_SECRET; only the demo date roll and the weekly reference syncs are exposed this way. */
export async function GET(request: Request, { params }: RouteContext<"/api/jobs/[job]">) {
  if (!authorized(request, process.env.CRON_SECRET) && !authorized(request, process.env.JOBS_SECRET)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { job } = await params;
  if (!CRON_JOBS.has(job as "refresh-demo") || !isJobName(job)) return Response.json({ error: "Unknown job" }, { status: 404 });
  const result = await runJob(job);
  return Response.json(result, { status: result.status === "failed" ? 500 : 200 });
}

/**
 * External schedulers POST with JOBS_SECRET. With ?background=1 the job is accepted at once and
 * finishes after the response (job_runs records the outcome), so the caller is billed for seconds.
 */
export async function POST(request: Request, { params }: RouteContext<"/api/jobs/[job]">) {
  if (!authorized(request, process.env.JOBS_SECRET)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { job } = await params;
  if (!isJobName(job)) return Response.json({ error: "Unknown job" }, { status: 404 });
  if (new URL(request.url).searchParams.get("background") === "1") {
    after(async () => { await runJob(job); });
    return Response.json({ status: "accepted" }, { status: 202 });
  }
  const result = await runJob(job);
  return Response.json(result, { status: result.status === "failed" ? 500 : 200 });
}
