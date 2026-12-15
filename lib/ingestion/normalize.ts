import { createHash } from "node:crypto";
import { z } from "zod";
import { stripDashes } from "@/lib/compliance/guard";
import { istDateString } from "@/lib/format/dates";
import { eventType } from "@/lib/db/schema";

export const rawItem = z.object({
  title: z.string().min(1), summary: z.string().nullish(), url: z.string().nullish(), publishedAt: z.date(),
  sourceName: z.string().min(1), type: z.enum(eventType.enumValues),
  symbol: z.string().optional(), bseCode: z.string().optional(), topic: z.string().optional(),
});

export type RawItem = z.infer<typeof rawItem>;
export type EventInput = ReturnType<typeof normalizeItem>;
export interface Source {
  id: string;
  enabled(): boolean;
  fetch(since: Date): Promise<RawItem[]>;
  normalize(raw: RawItem): EventInput;
}

export function textFromHtml(value: string) {
  // Named entities first, then numeric ones, so double-encoded text such as "&amp;#8377;" becomes "₹".
  return stripDashes(value.replace(/<[^>]+>/g, " ").replace(/&(?:nbsp|amp|lt|gt|quot|apos|#39);/g, (match) =>
    ({ "&nbsp;": " ", "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&#39;": "'" })[match] ?? " ",
  ).replace(/&#(x[0-9a-f]+|\d+);/gi, (_, code: string) => {
    const point = code[0].toLowerCase() === "x" ? parseInt(code.slice(1), 16) : Number(code);
    return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : " ";
  })).replace(/\s+/g, " ").trim();
}

export function eventDedupe(title: string, source: string, date: Date, scope = "") {
  const titleKey = title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  return createHash("sha256").update(JSON.stringify([titleKey, source.toLowerCase(), istDateString(date), scope])).digest("hex");
}

export function normalizeItem(value: RawItem) {
  const raw = rawItem.parse(value);
  const title = textFromHtml(raw.title).slice(0, 500);
  if (!title) throw new Error("Source item has no title.");
  const sourceName = textFromHtml(raw.sourceName).slice(0, 150);
  const url = z.url({ protocol: /^https?$/ }).safeParse(raw.url);
  return {
    title, sourceName, summary: raw.summary ? textFromHtml(raw.summary).slice(0, 640) : null,
    sourceUrl: url.success ? url.data : null, publishedAt: raw.publishedAt, type: raw.type,
    dedupeHash: eventDedupe(title, sourceName, raw.publishedAt),
    raw: { symbol: raw.symbol, bseCode: raw.bseCode, topic: raw.topic },
  };
}

export async function fetchSource(url: string | URL, source: string, headers?: HeadersInit) {
  try {
    // Some sources (FRED since Dec 2026) stall requests that carry no User-Agent, so always send one.
    const sent = new Headers(headers);
    if (!sent.has("User-Agent")) sent.set("User-Agent", "Mozilla/5.0 (compatible; LookthroughBot/1.0)");
    const response = await fetch(url, { signal: AbortSignal.timeout(8500), headers: sent, cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response;
  } catch (error) {
    // Never include authenticated source URLs in logs.
    const message = error instanceof Error && /^HTTP \d+$/.test(error.message) ? error.message : "request timed out or was unreachable";
    throw new Error(`${source}: ${message}.`);
  }
}
