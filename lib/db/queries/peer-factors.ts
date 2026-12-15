import { and, eq, inArray, isNotNull, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { instrumentFactorExposures as exposures, instruments, privateCompanyProfiles } from "@/lib/db/schema";
import { inheritPeerFactors, PEER_FACTOR_RATIONALE, peerSymbols } from "@/lib/private-markets/peer-factors";

export async function refreshPeerFactors() {
  return getDb().transaction(async (tx) => {
    const profiles = await tx.select({ instrumentId: instruments.id, peers: privateCompanyProfiles.peers })
      .from(privateCompanyProfiles).innerJoin(instruments, eq(instruments.id, privateCompanyProfiles.instrumentId))
      .where(and(isNotNull(instruments.ownerOrgId), eq(instruments.type, "unlisted_equity")))
      .orderBy(instruments.id).for("update", { of: privateCompanyProfiles });
    const symbols = peerSymbols(profiles.flatMap(({ peers }) => peers ?? []));
    const peerTags = symbols.length ? await tx.select({
      symbol: instruments.nseSymbol,
      factorId: exposures.factorId,
      direction: exposures.direction,
      strength: exposures.strength,
      status: exposures.status,
    }).from(exposures).innerJoin(instruments, eq(instruments.id, exposures.instrumentId))
      .where(and(inArray(instruments.nseSymbol, symbols), eq(instruments.type, "equity_listed"),
        isNull(instruments.ownerOrgId), eq(instruments.synthetic, false), eq(exposures.status, "approved")))
      .orderBy(instruments.id) : [];
    const tagsBySymbol = Map.groupBy(peerTags, ({ symbol }) => symbol);
    const generatedSuggestion = and(eq(exposures.status, "suggested"), eq(exposures.rationale, PEER_FACTOR_RATIONALE));

    let suggested = 0;
    let removed = 0;
    for (const { instrumentId, peers } of profiles) {
      const configured = peerSymbols(peers ?? []);
      const tags = configured.flatMap((symbol) => (tagsBySymbol.get(symbol) ?? []).map((tag) => ({ ...tag, symbol })));
      const inherited = inheritPeerFactors(configured, tags);
      if (inherited.length) {
        const direction = sql`excluded.direction`;
        const strength = sql`excluded.strength`;
        const rows = await tx.insert(exposures).values(inherited.map((tag) => ({ ...tag, instrumentId })))
          .onConflictDoUpdate({
            target: [exposures.instrumentId, exposures.factorId],
            set: { direction, strength },
            setWhere: and(generatedSuggestion, or(ne(exposures.direction, direction), ne(exposures.strength, strength))),
          }).returning({ factorId: exposures.factorId });
        suggested += rows.length;
      }
      const stale = await tx.delete(exposures).where(and(eq(exposures.instrumentId, instrumentId), generatedSuggestion,
        inherited.length ? notInArray(exposures.factorId, inherited.map(({ factorId }) => factorId)) : undefined,
      )).returning({ factorId: exposures.factorId });
      removed += stale.length;
    }
    return { suggested, removed };
  });
}
