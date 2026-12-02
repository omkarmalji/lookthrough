import "@/lib/env-load";
import { closeDb } from "@/lib/db/client";
import { suggestTags } from "@/lib/jobs/classify-events";

suggestTags(true).then((counts) => console.log(counts)).catch(() => {
  console.error("Could not tag the universe.");
  process.exitCode = 1;
}).finally(closeDb);
