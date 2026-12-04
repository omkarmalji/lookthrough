import { timingSafeEqual } from "node:crypto";
// Index sync pauses between NSE files and can take about a minute.
export const maxDuration = 300;
import { isJobName, runJob } from "@/lib/jobs/registry";

function authorized(request: Request, expected: string | undefined) {
  const authorization = request.headers.get("authorization");
  const supplied = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
  const token = Buffer.from(supplied);
  return Boolean(expected) && expected !== "change-me" && token.length === Buffer.byteLength(expected!) && timingSafeEqual(token, Buffer.from(expected!));
}

const CRON_JOBS = new Set(["refresh-demo", "sync-instruments", "sync-indices"] as const);

/** Vercel Cron calls GET with CRON_SECRET; only the demo date roll and the weekly instrument list sync are exposed this way. */
export async function GET(request: Request, { params }: RouteContext<"/api/jobs/[job]">) {
  if (!authorized(request, process.env.CRON_SECRET) && !authorized(request, process.env.JOBS_SECRET)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { job } = await params;
  if (!CRON_JOBS.has(job as "refresh-demo") || !isJobName(job)) return Response.json({ error: "Unknown job" }, { status: 404 });
  const result = await runJob(job);
  return Response.json(result, { status: result.status === "failed" ? 500 : 200 });
}

export async function POST(request: Request, { params }: RouteContext<"/api/jobs/[job]">) {
  if (!authorized(request, process.env.JOBS_SECRET)) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { job } = await params;
  if (!isJobName(job)) return Response.json({ error: "Unknown job" }, { status: 404 });
  const result = await runJob(job);
  return Response.json(result, { status: result.status === "failed" ? 500 : 200 });
}
