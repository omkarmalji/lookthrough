import { z } from "zod";
import { textFromHtml } from "@/lib/ingestion/normalize";
import { isRobotsDisallowed } from "./robots";

const dealerDomains = {
  sharescart: "sharescart.com",
  unlistedzone: "unlistedzone.com",
  planify: "planify.in",
  wwipl: "wwipl.com",
} as const;

export const dealerQuoteSource = z.strictObject({
  site: z.enum(["sharescart", "unlistedzone", "planify", "wwipl"]),
  url: z.url({ protocol: /^https?$/ }),
}).refine(({ site, url }) => {
  const page = new URL(url);
  const domain = dealerDomains[site];
  return !page.username && !page.password && !page.port
    && (page.hostname === domain || page.hostname === "www." + domain);
}, { path: ["url"], message: "Use a public URL on the selected dealer's website." });

export type DealerQuoteSource = z.infer<typeof dealerQuoteSource>;
type DealerSite = DealerQuoteSource["site"];

export function htmlToText(html: string): string {
  return textFromHtml(html.replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi, " "));
}

const priceLabels: Record<DealerSite, RegExp[]> = {
  sharescart: [/\bcurrent price\s*:?\s*₹?\s*([\d,.]+)/i],
  unlistedzone: [/₹\s*([\d,.]+)\s+indicative price\s*·\s*for information/i, /\bindicative price\s*:?\s*₹\s*([\d,.]+)/i],
  planify: [/₹\s*([\d,.]+)\s+price per share\b/i, /\bavailable at\s+₹\s*([\d,.]+)\s+per share\b/i],
  wwipl: [/\blast traded price\s*:?\s*₹?\s*([\d,.]+)/i],
};

export function parseDealerPrice(site: DealerSite, text: string): number | null {
  for (const label of priceLabels[site]) {
    const amount = label.exec(text)?.[1];
    if (!amount || !/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d+)?$/.test(amount)) continue;
    const price = Number(amount.replaceAll(",", ""));
    if (Number.isFinite(price) && price > 0) return price;
  }
  return null;
}

export function isDealerQuoteSpike(price: number, previous: number | null): boolean {
  return previous !== null && previous > 0 && Math.abs(price / previous - 1) > 0.4 + Number.EPSILON;
}

export function dealerQuotesEnabled(): boolean {
  return process.env.ENABLE_DEALER_QUOTES === "true";
}

const requestQueues = new Map<string, Promise<void>>();

/** Serialize requests by hostname, with two seconds between request starts. */
async function getText(url: URL): Promise<{ status: number; body: string }> {
  const previous = requestQueues.get(url.hostname);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  requestQueues.set(url.hostname, pending);
  await previous;
  const cooldown = new Promise<void>((resolve) => setTimeout(resolve, 2_000));
  try {
    const response = await fetch(url, {
      method: "GET",
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(15_000),
      headers: { "User-Agent": "LookthroughBot/1.0 (+portfolio monitoring)" },
    });
    if (!response.ok) {
      await response.body?.cancel();
      return { status: response.status, body: "" };
    }
    return { status: response.status, body: await response.text() };
  } catch {
    throw new Error("Dealer request failed.");
  } finally {
    void cooldown.then(() => {
      release();
      if (requestQueues.get(url.hostname) === pending) requestQueues.delete(url.hostname);
    });
  }
}

type RobotsCache = Map<string, Promise<string>>;

async function fetchRobots(url: URL): Promise<string> {
  const { status, body } = await getText(new URL("/robots.txt", url));
  if (status === 404 || status === 410) return "";
  if (status < 200 || status >= 300) throw new Error("Dealer robots rules unavailable.");
  return body;
}

/** The collector shares a fresh robots cache across the opted-in sources for one run. */
export async function fetchDealerQuote(source: DealerQuoteSource, robots: RobotsCache = new Map()): Promise<number | null> {
  if (!dealerQuotesEnabled()) return null;
  const parsed = dealerQuoteSource.safeParse(source);
  if (!parsed.success) return null;
  const url = new URL(parsed.data.url);
  url.hash = "";

  let rules = robots.get(url.origin);
  if (!rules) {
    rules = fetchRobots(url);
    robots.set(url.origin, rules);
  }
  if (isRobotsDisallowed(await rules, url.pathname + url.search)) return null;
  const { status, body } = await getText(url);
  if (status < 200 || status >= 300) throw new Error("Dealer page unavailable.");
  return parseDealerPrice(parsed.data.site, htmlToText(body));
}
