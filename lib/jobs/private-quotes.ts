import { refreshPeerFactors } from "@/lib/db/queries/peer-factors";
import { storeDealerQuote, trackedDealerSources } from "@/lib/db/queries/private-markets";
import { dealerQuotesEnabled, dealerQuoteSource, fetchDealerQuote } from "@/lib/private-markets/quotes";

/** Collect public indications for opted-in companies. */
export async function collectDealerQuotes() {
  const counts = { stored: 0, flagged: 0, skipped: 0, failed: 0 };
  if (!dealerQuotesEnabled()) return counts;

  const robots = new Map<string, Promise<string>>();
  for (const { instrumentId, sources } of await trackedDealerSources()) {
    if (!Array.isArray(sources)) continue;
    for (const source of sources) {
      const parsed = dealerQuoteSource.safeParse(source);
      if (!parsed.success) {
        counts.skipped++;
        continue;
      }
      try {
        const price = await fetchDealerQuote(parsed.data, robots);
        const result = price === null ? null : await storeDealerQuote(instrumentId, parsed.data, price, new Date());
        if (!result) {
          counts.skipped++;
          continue;
        }
        counts.stored++;
        if (result.flagged) counts.flagged++;
      } catch {
        counts.failed++;
      }
    }
  }
  return counts;
}

export async function refreshPrivateQuotes() {
  const quotes = await collectDealerQuotes();
  return { ...quotes, ...await refreshPeerFactors() };
}
