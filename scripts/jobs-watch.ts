import "@/lib/env-load";
import cron from "node-cron";
import { closeDb } from "@/lib/db/client";
import { jobs, runJob, type JobName } from "@/lib/jobs/registry";
import { IST } from "@/lib/format/dates";

const tasks = Object.entries(jobs).flatMap(([name, job]) => [job.schedule].flat().map((schedule) => cron.schedule(schedule, async () => {
  try {
    const result = await runJob(name as JobName);
    console.log(`${name}: ${result.status}`);
  } catch {
    console.error(`${name}: could not start`);
  }
}, { name, timezone: IST, noOverlap: true })));

console.log(`Watching ${tasks.length} schedules in ${IST}.`);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    tasks.forEach((task) => task.stop());
    await closeDb();
  });
}
