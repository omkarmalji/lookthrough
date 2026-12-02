import "@/lib/env-load";
import { closeDb } from "@/lib/db/client";
import { isJobName, runJob } from "@/lib/jobs/registry";

async function main() {
  const name = process.argv[2] ?? "";
  if (!isJobName(name)) {
    console.error("Provide a job name, for example: pnpm jobs:run run-all");
    process.exitCode = 1;
    return;
  }
  const result = await runJob(name);
  console.log(JSON.stringify(result, null, 2));
  if (result.status === "failed") process.exitCode = 1;
}

main().catch(() => { console.error("Could not run the job."); process.exitCode = 1; }).finally(closeDb);
