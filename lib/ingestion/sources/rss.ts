import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import { fetchSource, normalizeItem, type RawItem, type Source } from "../normalize";

const item = z.object({
  title: z.string(), description: z.string().optional(), link: z.string().optional(), pubDate: z.string(),
  symbol: z.string().optional(),
});
const parser = new XMLParser({ parseTagValue: false, processEntities: false, isArray: (name) => name === "item" });

function rss(id: string, sourceName: string, url: string, type: RawItem["type"]): Source {
  return {
    id, enabled: () => true, normalize: normalizeItem,
    async fetch(since) {
      const result = await fetchSource(url, sourceName, { "User-Agent": "Lookthrough private prototype", Accept: "application/rss+xml, application/xml, text/xml" });
      const xml = await result.text();
      if (/<!DOCTYPE/i.test(xml)) throw new Error(`${sourceName}: feed contained an unexpected document type.`);
      const parsed: unknown = parser.parse(xml);
      const feed = z.object({ rss: z.object({ channel: z.object({ item: z.array(z.unknown()).optional() }) }) }).safeParse(parsed);
      if (!feed.success) throw new Error(`${sourceName}: unexpected RSS format.`);
      return (feed.data.rss.channel.item ?? []).slice(0, 100).flatMap((candidate) => {
        const row = item.safeParse(candidate);
        if (!row.success) return [];
        const publishedAt = new Date(row.data.pubDate);
        if (!Number.isFinite(publishedAt.valueOf()) || publishedAt < since) return [];
        return [{ title: row.data.title, summary: row.data.description, url: row.data.link, symbol: row.data.symbol, publishedAt, sourceName, type }];
      });
    },
  };
}

export const nse = rss("nse", "NSE", "https://archives.nseindia.com/content/RSS/Online_announcements.xml", "corporate_filing");
export const sebi = rss("sebi", "SEBI", "https://www.sebi.gov.in/sebirss.xml", "regulatory");
export const rbiPress = rss("rbi-press", "RBI", "https://rbi.org.in/pressreleases_rss.xml", "regulatory");
export const rbiNotifications = rss("rbi-notifications", "RBI", "https://rbi.org.in/notifications_rss.xml", "regulatory");
