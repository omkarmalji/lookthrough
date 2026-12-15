import type { FactorTag } from "@/lib/engine/types";

type PeerFactor = Pick<FactorTag, "factorId" | "direction" | "strength" | "status"> & { symbol: string };

export const PEER_FACTOR_RATIONALE = "Derived from approved exposures of listed peers.";

export function peerSymbols(symbols: readonly string[]) {
  return [...new Set(symbols.map((symbol) => symbol.trim().toUpperCase()).filter(Boolean))];
}

export function inheritPeerFactors(symbols: readonly string[], exposures: readonly PeerFactor[]) {
  const peers = new Set(peerSymbols(symbols));
  const byFactor = new Map<string, Map<string, PeerFactor>>();
  for (const exposure of exposures) {
    const symbol = exposure.symbol.trim().toUpperCase();
    if (exposure.status !== "approved" || !peers.has(symbol)) continue;
    const votes = byFactor.get(exposure.factorId) ?? new Map<string, PeerFactor>();
    votes.set(symbol, exposure);
    byFactor.set(exposure.factorId, votes);
  }

  return [...byFactor].flatMap(([factorId, votes]) => {
    if (votes.size * 2 < peers.size) return [];
    const tags = [...votes.values()];
    const positive = tags.filter(({ direction }) => direction === "positive").length;
    const negative = tags.filter(({ direction }) => direction === "negative").length;
    const direction = positive * 2 > votes.size ? "positive" : negative * 2 > votes.size ? "negative" : "mixed";
    const strength = Math.round(tags.reduce((sum, tag) => sum + tag.strength, 0) / votes.size);
    return [{ factorId, direction, strength, status: "suggested", rationale: PEER_FACTOR_RATIONALE } as const];
  });
}
