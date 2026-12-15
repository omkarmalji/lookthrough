import { storePrivateNews, trackedPrivateNews } from "@/lib/db/queries/private-news";
import { normalizeItem } from "@/lib/ingestion/normalize";
import { fetchPrivateCompanyFeed } from "@/lib/ingestion/sources/private-companies";
import { classifyPrivateHeadline } from "@/lib/private-markets/news";
import { matchWorkspace } from "./match-events";

const PAUSE_MS = 1500;

export async function ingestPrivateNews() {
  const now = new Date();
  const since = new Date(now.valueOf() - 24 * 60 * 60_000);
  const profiles = await trackedPrivateNews();
  const counts = { added: 0, observed: 0, failed: 0, impacts: 0, cards: 0 };
  const workspaces = new Set<string>();
  for (const [index, profile] of profiles.entries()) {
    if (index > 0) await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    try {
      const headlines = await fetchPrivateCompanyFeed(profile, profile.clients, since);
      const items = headlines.flatMap((headline) => {
        if (headline.publishedAt > now) return [];
        try {
          const item = normalizeItem(headline);
          return [{ ...item, ...classifyPrivateHeadline(item.title) }];
        } catch {
          return [];
        }
      });
      counts.observed += items.length;
      if (!items.length) continue;
      counts.added += await storePrivateNews(profile, items);
      workspaces.add(profile.ownerOrgId);
    } catch {
      counts.failed++;
    }
  }
  for (const orgId of workspaces) {
    try {
      const { impacts, cards } = await matchWorkspace(orgId, false);
      counts.impacts += impacts;
      counts.cards += cards;
    } catch {
      counts.failed++;
    }
  }
  return counts;
}
