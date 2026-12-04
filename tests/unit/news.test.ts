import { describe, expect, it } from "vitest";
import { ruleSeverity } from "@/lib/engine/severity";
import { parseCompanyFeed, shortCompanyName } from "@/lib/ingestion/sources/google-news";
import { storyLeaders } from "@/lib/jobs/match-events";

const news = (title: string) => ruleSeverity({ type: "news", sourceName: "Mint", title }).severity;

describe("news severity", () => {
  it("scores daily market wraps and tip lists as routine", () => {
    expect(news("Sensex falls 300 points as IT stocks drag; Nifty ends below 25,700")).toBe(1);
    expect(news("Stock market today: top gainers and losers on NSE")).toBe(1);
    expect(news("Stocks to buy under 500: analysts list picks")).toBe(1);
  });

  it("treats company results, orders and deals in the news like filings", () => {
    expect(news("Tata Steel Q2 results: profit rises 40%")).toBe(2);
    expect(news("Bharat Electronics bags order worth 1,200 crore")).toBe(2);
    expect(news("US announces new tariff on Indian pharma imports")).toBe(2);
    expect(news("A quiet day for the rupee")).toBe(1);
  });
});

describe("story grouping", () => {
  it("lets one article lead a macro story covered by several outlets", () => {
    const at = (h: number) => new Date(Date.UTC(2026, 11, 4, h));
    const rows = [
      { id: "wrap", type: "news", severity: 1, publishedAt: at(9) },
      { id: "rbi-a", type: "news", severity: 2, publishedAt: at(8) },
      { id: "rbi-b", type: "news", severity: 2, publishedAt: at(6) },
      { id: "rupee", type: "news", severity: 2, publishedAt: at(7) },
      { id: "axis", type: "news", severity: 2, publishedAt: at(7) },
      { id: "circular", type: "regulatory", severity: 3, publishedAt: at(5) },
    ];
    const moves = [
      { eventId: "wrap", factorId: "rate", magnitude: 2 }, { eventId: "rbi-a", factorId: "rate", magnitude: 3 },
      { eventId: "rbi-b", factorId: "rate", magnitude: 3 }, { eventId: "rupee", factorId: "inr", magnitude: 3 },
      { eventId: "rupee", factorId: "rate", magnitude: 1 }, { eventId: "axis", factorId: "rate", magnitude: 2 },
      { eventId: "circular", factorId: "rate", magnitude: 3 },
    ];
    const leaders = storyLeaders(rows, [{ eventId: "axis" }], moves);
    expect(Object.fromEntries(leaders)).toEqual({ wrap: "rbi-a", "rbi-a": "rbi-a", "rbi-b": "rbi-a", rupee: "rupee" });
  });
});

describe("company headlines", () => {
  it("shortens legal names to the name used in headlines", () => {
    expect(shortCompanyName("HDFC Bank Limited")).toBe("HDFC Bank");
    expect(shortCompanyName("Larsen & Toubro Ltd.")).toBe("Larsen & Toubro");
    expect(shortCompanyName("Gail (India) Limited")).toBe("Gail");
    expect(shortCompanyName("Hindustan Aeronautics Limited")).toBe("Hindustan Aeronautics");
  });

  it("keeps Google News items that name the company and tags them with its symbol", () => {
    const xml = `<?xml version="1.0"?><rss><channel>
      <item><title>HDFC Bank raises deposit rates - The Economic Times</title><link>https://example.com/a</link><pubDate>Fri, 04 Dec 2026 08:00:00 GMT</pubDate><source url="https://economictimes.indiatimes.com">The Economic Times</source></item>
      <item><title>Private lenders under pressure - Mint</title><link>https://example.com/b</link><pubDate>Fri, 04 Dec 2026 09:00:00 GMT</pubDate><source url="https://livemint.com">Mint</source></item>
      <item><title>HDFC Bank old story - Mint</title><link>https://example.com/c</link><pubDate>Mon, 30 Nov 2026 09:00:00 GMT</pubDate></item>
    </channel></rss>`;
    const rows = parseCompanyFeed(xml, { name: "HDFC Bank", symbol: "HDFCBANK" }, new Date("2026-12-03T00:00:00Z"));
    expect(rows.map((row) => [row.title, row.sourceName, row.symbol, row.type])).toEqual([["HDFC Bank raises deposit rates", "The Economic Times", "HDFCBANK", "news"]]);
  });
});
