import "@/lib/env-load";
import { closeDb } from "@/lib/db/client";
import { llmAvailable } from "@/lib/llm/client";
import { upgradeCardNarratives } from "@/lib/llm/upgrade-cards";

/**
 * Rewrites template cards with the model, firm-level cards and newest events first.
 * Usage: pnpm cards:narrate [limit]. Pauses and retries when a free tier rate limit is hit.
 */
async function main() {
  if (!llmAvailable()) throw new Error("No LLM key configured. Set LLM_API_KEY (see .env.example).");
  let remaining = Number(process.argv[2] ?? 40);
  while (remaining > 0) {
    const result = await upgradeCardNarratives(null, Math.min(remaining, 10));
    remaining -= result.upgraded;
    console.log(`Rewrote ${result.upgraded} of ${result.attempted} cards.`);
    if (result.attempted === 0) break;
    if (result.rateLimited) {
      console.log("Rate limited. Waiting 60 seconds.");
      await new Promise((resolve) => setTimeout(resolve, 60_000));
    } else if (result.upgraded === 0) break;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error && !("query" in error) ? error.message : "Narration failed.");
  process.exitCode = 1;
}).finally(closeDb);
