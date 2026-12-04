import { describe, expect, it } from "vitest";
import { alreadyRaised, moveTitle, parseFredCsv, seriesMove } from "@/lib/ingestion/fred";
import { keywordFactors } from "@/lib/ingestion/keyword-rules";
import { parseTopicFeed } from "@/lib/ingestion/sources/google-news";
import { addDaysIso } from "@/lib/format/dates";
import { GLOBAL_SERIES, GLOBAL_TAGS, GLOBAL_WATCH } from "@/lib/reference/global";
import factorData from "@/scripts/data/factors.json";

describe("FRED CSV", () => {
  it("reads values, skips gaps and filters by start date", () => {
    const csv = "observation_date,SP500\r\n2026-11-20,7000.5\r\n2026-11-26,\r\n2026-11-27,.\r\n2026-12-01,7404.20\r\n";
    expect(parseFredCsv(csv, "2026-11-21")).toEqual([{ date: "2026-12-01", value: 7404.2 }]);
    expect(parseFredCsv(csv, "2026-01-01")).toHaveLength(2);
    expect(parseFredCsv("<html>blocked</html>", "2026-01-01")).toEqual([]);
  });

  it("measures a move against the last value at least a window earlier", () => {
    const values = [{ date: "2026-12-01", value: 100 }, { date: "2026-12-02", value: 103 }, { date: "2026-12-03", value: 99.91 }];
    const move = seriesMove(values, 1, addDaysIso)!;
    expect(move.base.value).toBe(103);
    expect(move.pct).toBeCloseTo(-3, 1);
    expect(moveTitle("S&P 500", "Index", move, 1)).toBe("S&P 500 down 3.0% in a day");
  });

  it("reads rate moves in points", () => {
    const values = [{ date: "2026-12-01", value: 4 }, { date: "2026-12-10", value: 3.75 }];
    const move = seriesMove(values, 7, addDaysIso)!;
    expect(moveTitle("Fed funds target (upper)", "%", move, 7)).toBe("Fed funds target (upper) down 0.25 points to 3.75% in 7 days");
  });
});

describe("macro event once per move", () => {
  it("skips a series that already raised an event inside the window", () => {
    expect(alreadyRaised(null, "2026-12-10", 7, addDaysIso)).toBe(false);
    expect(alreadyRaised("2026-12-04", "2026-12-10", 7, addDaysIso)).toBe(true);
    expect(alreadyRaised("2026-12-03", "2026-12-10", 7, addDaysIso)).toBe(false);
    expect(alreadyRaised("2026-12-09", "2026-12-10", 1, addDaysIso)).toBe(false);
  });
});

describe("global keyword rules", () => {
  const slugs = (title: string) => keywordFactors(title, "").map((hit) => hit.slug);

  it("tags war, Fed, oil and world market stories", () => {
    expect(slugs("Missile strikes hit Kyiv as ceasefire talks stall")).toContain("armed_conflict");
    expect(slugs("Israel and Iran trade strikes overnight")).toContain("middle_east_conflict");
    expect(slugs("Powell signals the Fed will hold rates in December")).toContain("us_rates");
    expect(slugs("Oil prices jump as OPEC+ extends output cuts")).toContain("crude_oil");
    expect(slugs("US jobs report beats forecasts")).toContain("us_economy");
    expect(slugs("Wall Street slides as Nasdaq drops 3%")).toContain("global_equity_markets");
  });

  it("leaves unrelated words alone", () => {
    expect(slugs("Software firm issues a warning on margins")).not.toContain("armed_conflict");
    expect(slugs("Accurate maps key to victory in the Revolutionary War")).not.toContain("armed_conflict");
    expect(slugs("Republicans' civil war over the budget deepens")).not.toContain("armed_conflict");
    expect(slugs("Local football club wins the cup")).toEqual([]);
  });
});

describe("Google News topics", () => {
  it("strips the publisher suffix and keeps recent items", () => {
    const xml = `<rss><channel><item><title>Fed holds rates steady - Reuters</title><link>https://example.com/a</link><pubDate>Fri, 04 Dec 2026 10:00:00 GMT</pubDate><source url="https://reuters.com">Reuters</source></item>
      <item><title>Fed holds rates steady - WSMV</title><pubDate>Fri, 04 Dec 2026 11:00:00 GMT</pubDate></item>
      <item><title>Fed holds rates steady - Axios</title><pubDate>Fri, 04 Dec 2026 11:00:00 GMT</pubDate></item>
      <item><title>Old story - AP</title><pubDate>Mon, 01 Jan 2024 10:00:00 GMT</pubDate></item></channel></rss>`;
    const rows = parseTopicFeed(xml, "news", new Date("2026-12-03T00:00:00Z"));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ title: "Fed holds rates steady", type: "news" });
  });
});

describe("global reference data", () => {
  it("links series and tags only to factors that exist", () => {
    const known = new Set([...factorData.map((row) => row.slug), "armed_conflict", "global_equity_markets", "us_economy"]);
    for (const series of GLOBAL_SERIES) if (series.factorSlug) expect(known).toContain(series.factorSlug);
    for (const tag of GLOBAL_TAGS) expect(known).toContain(tag.slug);
    for (const group of GLOBAL_WATCH) for (const slug of group.slugs) expect(known).toContain(slug);
    expect(new Set(GLOBAL_SERIES.map((row) => row.code)).size).toBe(GLOBAL_SERIES.length);
  });
});
