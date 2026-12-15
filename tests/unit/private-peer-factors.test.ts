import { expect, it } from "vitest";
import { inheritPeerFactors, PEER_FACTOR_RATIONALE } from "@/lib/private-markets/peer-factors";

it("uses half of the distinct configured peers and counts only approved exposures", () => {
  expect(inheritPeerFactors(["ALPHA", " beta ", "GAMMA", "DELTA", "alpha"], [
    { symbol: "ALPHA", factorId: "rates", direction: "negative", strength: 1, status: "approved" },
    { symbol: "BETA", factorId: "rates", direction: "negative", strength: 2, status: "approved" },
    { symbol: "GAMMA", factorId: "rates", direction: "positive", strength: 3, status: "suggested" },
    { symbol: "DELTA", factorId: "rates", direction: "positive", strength: 3, status: "rejected" },
    { symbol: "ALPHA", factorId: "oil", direction: "mixed", strength: 3, status: "approved" },
    { symbol: "ALPHA", factorId: "oil", direction: "mixed", strength: 3, status: "approved" },
    { symbol: "OTHER", factorId: "oil", direction: "positive", strength: 1, status: "approved" },
  ])).toEqual([{ factorId: "rates", direction: "negative", strength: 2, status: "suggested", rationale: PEER_FACTOR_RATIONALE }]);
});

it("uses the majority among peers with the factor and marks ties or split votes as mixed", () => {
  const positive = { symbol: "A", factorId: "rates", direction: "positive", strength: 3, status: "approved" } as const;
  const negative = { ...positive, symbol: "B", direction: "negative", strength: 1 } as const;
  const mixed = { ...positive, symbol: "C", direction: "mixed", strength: 2 } as const;
  expect(inheritPeerFactors(["A", "B", "C", "D"], [positive, negative, { ...positive, symbol: "C" }]))
    .toMatchObject([{ direction: "positive", strength: 2 }]);
  expect(inheritPeerFactors(["A", "B", "C"], [positive, negative, mixed]))
    .toMatchObject([{ direction: "mixed", strength: 2 }]);
  expect(inheritPeerFactors(["A", "B"], [positive, negative])).toMatchObject([{ direction: "mixed" }]);
  expect(inheritPeerFactors([], [positive])).toEqual([]);
  expect(inheritPeerFactors(["A", "B", "C"], [positive])).toEqual([]);
});
