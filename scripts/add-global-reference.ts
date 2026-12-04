import "@/lib/env-load";
import { closeDb, getDb } from "@/lib/db/client";
import { applyGlobalReference } from "@/lib/reference/global";

/** Adds the global factors, FRED series and factor tags to an existing database. Insert only, safe to rerun. */
async function main() {
  const result = await getDb().transaction((tx) => applyGlobalReference(tx));
  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => { console.error(error instanceof Error ? error.message : "Could not add global reference data."); process.exitCode = 1; }).finally(closeDb);
