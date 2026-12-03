import { describe, expect, it } from "vitest";
import { check, checkFields, stripDashes } from "@/lib/compliance/guard";

describe("compliance guard: blocks advice", () => {
  const blocked: [string, string][] = [
    ["investors should consider selling", "sell"],
    ["You should buy more HDFC Bank.", "buy"],
    ["We recommend a review of the position.", "recommend"],
    ["Hold the stock through results.", "hold"],
    ["Keep holding the fund.", "hold"],
    ["Clients may want to exit before the event.", "exit"],
    ["It may be time to accumulate.", "accumulate"],
    ["Reduce exposure to metals.", "reduce"],
    ["Trim the position.", "trim"],
    ["Add on dips.", "add"],
    ["Switch to a debt fund.", "switch"],
    ["Rebalance the portfolio.", "rebalance"],
    ["Book profits in IT.", "book profit"],
    ["Target price of 1,900.", "target price"],
    ["Place a stop loss.", "stop loss"],
    ["This is a top pick.", "top pick"],
    ["Analysts see an upside of 20%.", "upside"],
    ["There is 15% upside from here.", "upside"],
    ["Shares rated overweight.", "rating"],
    ["Consider the impact on your plan.", "consider"],
    ["Promoter sold 2% stake", "sell"],
  ];
  for (const [text, term] of blocked) {
    it(`blocks: ${text}`, () => {
      const r = check(text);
      expect(r.passed).toBe(false);
      expect(r.blockedTerms).toContain(term);
    });
  }
  it("blocks em and en dashes", () => {
    expect(check("Oil rose — sharply").blockedTerms).toContain("dash");
    expect(check("5–10 days").passed).toBe(false);
  });
});

describe("compliance guard: allows neutral facts", () => {
  const allowed = [
    "Your holdings in HDFC Bank are worth 12.4 lakh.",
    "The Reserve Bank kept the repo rate unchanged at 6.5%.",
    "Shareholding pattern filed for the quarter.",
    "Additional disclosures were made to the exchange.",
    "The household portfolio has 4 funds.",
    "This touches 3 holdings through crude oil sensitivity.",
    "Brent crude rose 8.2% in five days.",
    "SEBI issued a circular on F&O position limits.",
    "The holding becomes long-term from 14 Mar 2027.",
    "The fund exited no positions this month.".replace("exited no positions", "disclosed its portfolio"),
    "A credit rating agency revised the outlook.",
    "Exposure is concentrated in two banks.",
  ];
  for (const text of allowed) {
    it(`allows: ${text}`, () => expect(check(text)).toEqual({ passed: true, blockedTerms: [] }));
  }
});

describe("helpers", () => {
  it("checks several fields", () => {
    const r = checkFields({ a: "Fine text.", b: "You should sell." });
    expect(r.passed).toBe(false);
    expect(r.blockedTerms.sort()).toEqual(["sell", "you should"]);
  });
  it("exempts a supplied source title and blocks invented quotes", () => {
    expect(check('The source headline reads "Promoter sold 2% stake".', ["Promoter sold 2% stake"]).passed).toBe(true);
    expect(check('"Investors should consider selling."', ["Promoter sold 2% stake"]).passed).toBe(false);
    expect(check('"Investors should consider selling."', ["Investors should consider selling."]).passed).toBe(false);
  });
  it("strips dashes", () => {
    expect(stripDashes("Oil rose — sharply, 5–10%")).toBe("Oil rose, sharply, 5-10%");
  });
});
