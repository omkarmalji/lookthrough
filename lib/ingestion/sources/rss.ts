import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import { keywordFactors } from "../keyword-rules";
import { fetchSource, normalizeItem, type RawItem, type Source } from "../normalize";

const item = z.object({
  title: z.string(), description: z.string().optional(), link: z.string().optional(), pubDate: z.string(),
  symbol: z.string().optional(),
});
const parser = new XMLParser({ parseTagValue: false, processEntities: false, isArray: (name) => name === "item" });

const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; LookthroughBot/1.0; RSS reader)", Accept: "application/rss+xml, application/xml, text/xml" };

async function readFeed(url: string, sourceName: string) {
  const xml = await (await fetchSource(url, sourceName, HEADERS)).text();
  if (/<!DOCTYPE/i.test(xml)) throw new Error(`${sourceName}: feed contained an unexpected document type.`);
  const parsed: unknown = parser.parse(xml);
  const feed = z.object({ rss: z.object({ channel: z.object({ item: z.array(z.unknown()).optional() }) }) }).safeParse(parsed);
  if (!feed.success) throw new Error(`${sourceName}: unexpected RSS format.`);
  return feed.data.rss.channel.item ?? [];
}

function rss(id: string, sourceName: string, url: string, type: RawItem["type"], options: { retryEmpty?: boolean; trackedOnly?: boolean } = {}): Source {
  return {
    id, enabled: () => true, normalize: normalizeItem,
    async fetch(since) {
      let items: unknown[];
      try { items = await readFeed(url, sourceName); } catch (error) { if (!options.retryEmpty) throw error; items = []; }
      // NSE intermittently serves an empty or blocked page; one delayed retry usually returns the real feed.
      if (!items.length && options.retryEmpty) {
        await new Promise((resolve) => setTimeout(resolve, 5000));
        items = await readFeed(url, sourceName);
      }
      return items.slice(0, 100).flatMap((candidate) => {
        const row = item.safeParse(candidate);
        if (!row.success) return [];
        const publishedAt = new Date(row.data.pubDate);
        if (!Number.isFinite(publishedAt.valueOf()) || publishedAt < since) return [];
        // World feeds carry sport and culture too: keep only stories that name a tracked factor.
        if (options.trackedOnly && !keywordFactors(row.data.title, row.data.description ?? "").length) return [];
        return [{ title: row.data.title, summary: row.data.description, url: row.data.link, symbol: row.data.symbol, publishedAt, sourceName, type }];
      });
    },
  };
}

export const nse = rss("nse", "NSE", "https://archives.nseindia.com/content/RSS/Online_announcements.xml", "corporate_filing", { retryEmpty: true });

// Publisher feeds meant for syndication. Business Standard, Moneycontrol and BSE refuse automated readers, so they are not used.
export const publishers = [
  rss("et-markets", "Economic Times", "https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms", "news"),
  rss("et-economy", "Economic Times", "https://economictimes.indiatimes.com/news/economy/rssfeeds/1373380680.cms", "news"),
  rss("mint-markets", "Mint", "https://www.livemint.com/rss/markets", "news"),
  rss("mint-companies", "Mint", "https://www.livemint.com/rss/companies", "news"),
  rss("bl-markets", "BusinessLine", "https://www.thehindubusinessline.com/markets/feeder/default.rss", "news"),
  rss("bl-companies", "BusinessLine", "https://www.thehindubusinessline.com/companies/feeder/default.rss", "news"),
];
// World desks for war, the Fed and oil. Only items matching a tracked factor are stored.
export const world = [
  rss("bbc-world", "BBC News", "https://feeds.bbci.co.uk/news/world/rss.xml", "geopolitical", { trackedOnly: true }),
  rss("bbc-business", "BBC News", "https://feeds.bbci.co.uk/news/business/rss.xml", "news", { trackedOnly: true }),
  rss("aljazeera", "Al Jazeera", "https://www.aljazeera.com/xml/rss/all.xml", "geopolitical", { trackedOnly: true }),
];
export const sebi = rss("sebi", "SEBI", "https://www.sebi.gov.in/sebirss.xml", "regulatory");
export const rbiPress = rss("rbi-press", "RBI", "https://rbi.org.in/pressreleases_rss.xml", "regulatory");
export const rbiNotifications = rss("rbi-notifications", "RBI", "https://rbi.org.in/notifications_rss.xml", "regulatory");
