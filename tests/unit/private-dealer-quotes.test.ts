import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchDealerQuote, htmlToText, isDealerQuoteSpike, parseDealerPrice } from "@/lib/private-markets/quotes";

describe("dealer quote parsing", () => {
  it.each([
    ["sharescart", "sharescart-goodluck.md", 398.00],
    ["unlistedzone", "unlistedzone-goodluck.md", 398],
    ["planify", "planify-s3v.md", 527.5],
    ["wwipl", "wwipl-regency.md", 128.00],
  ] as const)("reads the %s fixture", (site, file, expected) => {
    const fixture = readFileSync(new URL("../fixtures/dealers/" + file, import.meta.url), "utf8");
    expect(parseDealerPrice(site, fixture)).toBe(expected);
  });

  it.each(["sharescart", "unlistedzone", "planify", "wwipl"] as const)("requires the %s price label", (site) => {
    expect(parseDealerPrice(site, "Company ₹398.00 Similar company ₹1,496.00")).toBeNull();
  });

  it("removes scripts, styles, comments and tags, then decodes and collapses the rendered text", () => {
    const text = htmlToText(
      "<style>Current Price ₹22</style><script>Current Price ₹33</script><!-- Current Price ₹44 -->" +
      "<div> &#x20B9;50 </div><p>Current&nbsp;<b>Price</b></p>\n<p>&#8377;&nbsp;1,23,456.50</p>",
    );
    expect(text).toBe("₹50 Current Price ₹ 1,23,456.50");
    expect(parseDealerPrice("sharescart", text)).toBe(123456.5);
  });

  it("reads Planify's prose when the primary label is missing", () => {
    expect(parseDealerPrice("planify", "Available at ₹527.50 per share, with a face value of ₹10.00 per share.")).toBe(527.5);
  });

  it("flags moves strictly above forty percent in either direction", () => {
    expect(isDealerQuoteSpike(140, 100)).toBe(false);
    expect(isDealerQuoteSpike(60, 100)).toBe(false);
    expect(isDealerQuoteSpike(140.01, 100)).toBe(true);
    expect(isDealerQuoteSpike(59.99, 100)).toBe(true);
    expect(isDealerQuoteSpike(200, null)).toBe(false);
  });
});

describe("dealer requests", () => {
  afterEach(async () => {
    if (vi.isFakeTimers()) await vi.runAllTimersAsync();
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("does not call out when disabled or when the URL does not belong to the dealer", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    vi.stubEnv("ENABLE_DEALER_QUOTES", "false");
    expect(await fetchDealerQuote({ site: "sharescart", url: "https://sharescart.com/public-co" })).toBeNull();
    vi.stubEnv("ENABLE_DEALER_QUOTES", "true");
    expect(await fetchDealerQuote({ site: "sharescart", url: "https://private.example/client" })).toBeNull();
    expect(await fetchDealerQuote({ site: "sharescart", url: "https://client-secret@sharescart.com/public-co" })).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("uses only public URLs and the bot header, caches robots, and spaces concurrent requests", async () => {
    vi.useFakeTimers();
    vi.stubEnv("ENABLE_DEALER_QUOTES", "true");
    const started = Date.now();
    const times: number[] = [];
    const fetch = vi.fn<(url: URL, options: RequestInit) => Promise<Response>>(async (url) => {
      times.push(Date.now() - started);
      return new Response(url.pathname === "/robots.txt" ?
        "User-agent: OtherBot\nDisallow: /\nUser-agent: *\nDisallow:\nDisallow: /restricted\nDisallow: /*.pdf$" :
        "<span>Current Price</span> &#8377;398.00");
    });
    vi.stubGlobal("fetch", fetch);
    const callouts = new Map<string, Promise<string>>();
    const urls = ["restricted/page", "factsheet.pdf", "public-co", "another-public-co"];
    const quotes = Promise.all(urls.map((path) => fetchDealerQuote({ site: "sharescart", url: "https://sharescart.com/" + path }, callouts)));
    await vi.runAllTimersAsync();
    expect(await quotes).toEqual([null, null, 398, 398]);
    expect(fetch.mock.calls.map(([url]) => url.href)).toEqual([
      "https://sharescart.com/robots.txt",
      "https://sharescart.com/public-co",
      "https://sharescart.com/another-public-co",
    ]);
    for (const [, options] of fetch.mock.calls) {
      expect(options).toEqual({
        method: "GET", cache: "no-store", redirect: "manual", signal: expect.any(AbortSignal),
        headers: { "User-Agent": "LookthroughBot/1.0 (+portfolio monitoring)" },
      });
    }
    expect(times).toEqual([0, 2_000, 4_000]);
  });

  it("does not follow redirects from robots or dealer pages", async () => {
    vi.useFakeTimers();
    vi.stubEnv("ENABLE_DEALER_QUOTES", "true");
    const fetch = vi.fn(async (url: URL) => url.pathname === "/robots.txt" ? new Response("", { status: 404 }) :
      new Response("", { status: 302, headers: { Location: "https://private.example/redirect" } }));
    vi.stubGlobal("fetch", fetch);
    const quote = fetchDealerQuote({ site: "sharescart", url: "https://sharescart.com/public-co" });
    const expectation = expect(quote).rejects.toThrow("Dealer page unavailable.");
    await vi.runAllTimersAsync();
    await expectation;
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
