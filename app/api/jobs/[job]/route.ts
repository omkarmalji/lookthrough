import { timingSafeEqual } from "node:crypto";
import { isJobName, runJob } from "@/lib/jobs/registry";

export async function POST(request: Request, { params }: RouteContext<"/api/jobs/[job]">) {
  const expected = process.env.JOBS_SECRET;
  const authorization = request.headers.get("authorization");
  const supplied = authorization?.startsWith("Bearer ") ? authorization.slice(7) : "";
  const token = Buffer.from(supplied);
  if (!expected || expected === "change-me" || token.length !== Buffer.byteLength(expected) || !timingSafeEqual(token, Buffer.from(expected))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { job } = await params;
  if (!isJobName(job)) return Response.json({ error: "Unknown job" }, { status: 404 });
  const result = await runJob(job);
  return Response.json(result, { status: result.status === "failed" ? 500 : 200 });
}
