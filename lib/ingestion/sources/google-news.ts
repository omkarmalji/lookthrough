import { XMLParser } from "fast-xml-parser";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { holdings, instruments } from "@/lib/db/schema";
import { shortCompanyName } from "@/lib/engine/company-name";
import { fetchSource, normalizeItem, textFromHtml, type RawItem, type Source } from "../normalize";

export { shortCompanyName } from "@/lib/engine/company-name";

const parser = new XMLParser({ parseTagValue: false, processEntities: false, isArray: (name) => name === "item" });
const item = z.object({ title: z.string(), link: z.string().optional(), pubDate: z.string(), source: z.unknown().optional() });
const LIMIT = 25;
const PAUSE_MS = 1500;

/** Google News titles end in " - Publisher". Keep the item only when the headline names the company. */
export function parseCompanyFeed(xml: string, company: { name: string; symbol?: string }, since: Date): RawItem[] {
  const parsed = z.object({ rss: z.object({ channel: z.object({ item: z.array(z.unknown()).optional() }) }) }).safeParse(parser.parse(xml));
  if (!parsed.success) return [];
  const words = (value: string) => value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
  const needle = words(company.name);
  if (!needle) return [];
  return (parsed.data.rss.channel.item ?? []).slice(0, 20).flatMap((candidate): RawItem[] => {
    const row = item.safeParse(candidate);
    if (!row.success) return [];
    const publishedAt = new Date(row.data.pubDate);
    if (!Number.isFinite(publishedAt.valueOf()) || publishedAt < since) return [];
    const publisher = typeof row.data.source === "string" ? row.data.source : / - ([^-]+)$/.exec(row.data.title)?.[1] ?? "Google News";
    const title = row.data.title.replace(/ - [^-]+$/, "").trim();
    if (!` ${words(textFromHtml(title))} `.includes(` ${needle} `)) return [];
    return [{ title, url: row.data.link, sourceName: publisher.trim().slice(0, 120), publishedAt, type: "news", symbol: company.symbol }];
  });
}

export async function fetchCompanyFeed(query: string, company: { name: string; symbol?: string }, since: Date) {
  const url = new URL("https://news.google.com/rss/search");
  url.search = new URLSearchParams({ q: query, hl: "en-IN", gl: "IN", ceid: "IN:en" }).toString();
  const rss = await fetchSource(url, "Google News", { "User-Agent": "Mozilla/5.0 (compatible; LookthroughBot/1.0; RSS reader)" });
  return parseCompanyFeed(await rss.text(), company, since);
}

/** Headlines for the listed companies clients hold the most of, one query each, spaced out. */
export const googleNews: Source = {
  id: "google-news", enabled: () => true, normalize: normalizeItem,
  async fetch(since) {
    const db = getDb();
    const held = await db.execute<{ name: string; symbol: string }>(sql`
      select i.name, i.nse_symbol as symbol from ${instruments} i join ${holdings} h on h.instrument_id = i.id
      where i.type = 'equity_listed' and i.owner_org_id is null and not i.synthetic and i.nse_symbol is not null
      group by i.id order by sum(coalesce(h.value_inr, 0)) desc limit ${LIMIT}`);
    const out: RawItem[] = [];
    for (const company of [...held]) {
      const name = shortCompanyName(company.name);
      if (name.length < 4) continue;
      try {
        out.push(...await fetchCompanyFeed(`"${name}" when:1d`, { name, symbol: company.symbol }, since));
      } catch { /* One company failing must not stop the others. */ }
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    }
    return out;
  },
};

/** Global desks the PMS follows: war, the Fed, oil and the US economy. One query each, spaced out. */
const TOPICS: { q: string; type: RawItem["type"] }[] = [
  { q: "war OR ceasefire OR airstrike OR missile", type: "geopolitical" },
  { q: "\"Federal Reserve\" OR \"Fed rate\" OR FOMC", type: "news" },
  { q: "\"oil prices\" OR OPEC OR \"Brent crude\"", type: "news" },
  { q: "\"US economy\" OR \"US inflation\" OR \"US jobs\"", type: "news" },
];

/** Social posts and syndicated US local TV call signs (WSMV, KPTV) repeat wire copy. */
const SKIP_PUBLISHER = /^(facebook|youtube|x|instagram|tiktok|reddit|msn|yahoo)|^[KW][A-Z]{2,3}(-?TV)?$/i;

export function parseTopicFeed(xml: string, type: RawItem["type"], since: Date): RawItem[] {
  const parsed = z.object({ rss: z.object({ channel: z.object({ item: z.array(z.unknown()).optional() }) }) }).safeParse(parser.parse(xml));
  if (!parsed.success) return [];
  const seen = new Set<string>();
  return (parsed.data.rss.channel.item ?? []).slice(0, 20).flatMap((candidate): RawItem[] => {
    const row = item.safeParse(candidate);
    if (!row.success) return [];
    const publishedAt = new Date(row.data.pubDate);
    if (!Number.isFinite(publishedAt.valueOf()) || publishedAt < since) return [];
    const publisher = (typeof row.data.source === "string" ? row.data.source : / - ([^-]+)$/.exec(row.data.title)?.[1] ?? "Google News").trim();
    const title = row.data.title.replace(/ - [^-]+$/, "").trim();
    const key = title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    if (SKIP_PUBLISHER.test(publisher) || seen.has(key)) return [];
    seen.add(key);
    return [{ title, url: row.data.link, sourceName: publisher.slice(0, 120), publishedAt, type }];
  });
}

export const googleTopics: Source = {
  id: "google-topics", enabled: () => true, normalize: normalizeItem,
  async fetch(since) {
    const out: RawItem[] = [];
    for (const topic of TOPICS) {
      const url = new URL("https://news.google.com/rss/search");
      url.search = new URLSearchParams({ q: `${topic.q} when:1d`, hl: "en-US", gl: "US", ceid: "US:en" }).toString();
      try {
        const xml = await (await fetchSource(url, "Google News", { "User-Agent": "Mozilla/5.0 (compatible; LookthroughBot/1.0; RSS reader)" })).text();
        out.push(...parseTopicFeed(xml, topic.type, since));
      } catch { /* One topic failing must not stop the others. */ }
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    }
    return out;
  },
};
