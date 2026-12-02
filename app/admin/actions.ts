"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth/session";
import { isJobName, runJob } from "@/lib/jobs/registry";

export async function startJob(form: FormData) {
  await requireAdmin();
  const job = form.get("job");
  if (typeof job !== "string" || !isJobName(job)) return { ok: false, message: "Unknown job." };
  const result = await runJob(job);
  revalidatePath("/admin", "layout");
  revalidatePath("/app", "layout");
  const messages: Record<string, string> = {
    recent: "This job is already running or ran recently.", completed: "Job completed.",
    partial: "Job completed. Some sources or items were unavailable.", failed: "Job failed. See the job history.",
  };
  return { ok: result.status !== "failed", message: messages[result.status] ?? "Job finished." };
}
