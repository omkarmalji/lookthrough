import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { refreshEstimates } from "@/lib/db/queries/estimates";
import { getDb } from "@/lib/db/client";
import { eventEntities, eventFactors, events, impactCards, impacts, orgs, prices, llmAuditLog } from "@/lib/db/schema";
import { loadPortfolioData } from "@/lib/db/queries/portfolio";
import { findAnalogues, type PastEvent, type PricePoint } from "@/lib/engine/analogues";
import { totalValue } from "@/lib/engine/lookthrough";
import { matchEvent, type MatchResult } from "@/lib/engine/matching";
import type { EngineEvent, LookthroughLine } from "@/lib/engine/types";
import { buildImpactCard } from "@/lib/llm/cards";
import { upgradeCardNarratives } from "@/lib/llm/upgrade-cards";
import { hashInput, type AuditEntry } from "@/lib/llm/audit";
import { CARD_PROMPT_VERSION, type CardPromptInput } from "@/lib/llm/prompts/card";
import { addDaysIso, istDateString } from "@/lib/format/dates";
import { flags } from "@/lib/env";

/** How many cards a scheduled match rewrites with the model per workspace. */
export const NARRATE_LIMIT = 12;

/**
 * Recomputes impacts and cards for one workspace. Cards are written with
 * templates inside the transaction; model narratives run after commit so a
 * slow or rate-limited model never holds a database connection or lock.
 * `narrate`: false skips the model, true uses NARRATE_LIMIT, a number sets the limit.
 */
export async function matchWorkspace(orgId: string, narrate: boolean | number = true) {
  const result = await computeWorkspace(orgId);
  const limit = narrate === true ? NARRATE_LIMIT : narrate === false ? 0 : narrate;
  const narrated = limit > 0 ? await upgradeCardNarratives(orgId, limit) : null;
  return { ...result, narrated: narrated?.upgraded ?? 0 };
}

/**
 * Many outlets cover one macro story in different words ("RBI hikes repo", "Rupee lifts after RBI").
 * News that names no company is grouped by IST day and its strongest factor; the most severe, then
 * newest, article leads the group and the rest raise no separate card. Maps each grouped event to its leader.
 */
export function storyLeaders(
  rows: { id: string; type: string; severity: number | null; publishedAt: Date }[],
  entities: { eventId: string }[],
  moves: { eventId: string; factorId: string; magnitude: number }[],
) {
  const named = new Set(entities.map((entity) => entity.eventId));
  const groups = new Map<string, typeof rows>();
  const keyOf = new Map<string, string>();
  for (const row of rows) {
    if ((row.type !== "news" && row.type !== "geopolitical") || named.has(row.id)) continue;
    const primary = moves.filter((move) => move.eventId === row.id).sort((a, b) => b.magnitude - a.magnitude || a.factorId.localeCompare(b.factorId))[0];
    if (!primary) continue;
    const key = `${istDateString(row.publishedAt)}:${primary.factorId}`;
    keyOf.set(row.id, key);
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const leaderOf = new Map([...groups].map(([key, members]) => [key, [...members].sort((a, b) =>
    (b.severity ?? 0) - (a.severity ?? 0) || b.publishedAt.valueOf() - a.publishedAt.valueOf())[0].id]));
  return new Map([...keyOf].map(([id, key]) => [id, leaderOf.get(key)!]));
}

async function computeWorkspace(orgId: string) {
  const db = getDb();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${orgId}, 1))`);
    const organization = await tx.query.orgs.findFirst({ where: eq(orgs.id, orgId) });
    if (!organization) return { impacts: 0, cards: 0 };
    const [portfolio, rows] = await Promise.all([
      loadPortfolioData(tx, orgId, organization.isDemo),
      tx.select().from(events).where(and(
        or(isNull(events.createdByOrgId), eq(events.createdByOrgId, orgId)),
        inArray(events.status, ["classified", "matched"]),
        sql`${events.publishedAt} >= ${addDaysIso(istDateString(), -180)}::date`,
      )).orderBy(desc(events.publishedAt), events.id),
    ]);
    if (!rows.length) return { impacts: 0, cards: 0 };
    const ids = rows.map((row) => row.id);
    const clientLines = portfolio.people.map((person) => ({
      person, lines: portfolio.expand(portfolio.valued.filter((row) => row.portfolio.clientId === person.id)),
    }));
    const book = portfolio.expand(portfolio.valued);
    const instrumentIds = book.flatMap((line) => line.underlyingInstrumentId ? [line.underlyingInstrumentId] : []);
    const priceSources = organization.isDemo ? ["demo"] : flags.unlicensedPrices() ? ["amfi", "yahoo"] : ["amfi"];
    const [entities, moves, closes, existing] = await Promise.all([
      tx.select().from(eventEntities).where(inArray(eventEntities.eventId, ids)),
      tx.select().from(eventFactors).where(inArray(eventFactors.eventId, ids)),
      instrumentIds.length ? tx.selectDistinctOn([prices.instrumentId, prices.date]).from(prices).where(and(
        inArray(prices.instrumentId, instrumentIds), inArray(prices.source, priceSources),
      )).orderBy(prices.instrumentId, prices.date, prices.source) : [],
      tx.select().from(impactCards).where(and(eq(impactCards.orgId, orgId), inArray(impactCards.eventId, ids))),
    ]);
    const past: PastEvent[] = rows.map((row) => ({
      id: row.id, title: row.title, publishedAt: row.publishedAt.toISOString(),
      factors: moves.filter((move) => move.eventId === row.id),
    }));
    const series = new Map<string, PricePoint[]>();
    for (const price of closes) {
      const list = series.get(price.instrumentId) ?? [];
      list.push(price);
      series.set(price.instrumentId, list);
    }
    const oldCards = new Map(existing.map((card) => [`${card.eventId}:${card.clientId ?? ""}`, card]));
    type NewImpact = typeof impacts.$inferInsert;
    type NewCard = typeof impactCards.$inferInsert;
    const nextImpacts: NewImpact[] = [];
    const nextCards: NewCard[] = [];
    const retained = new Set<string>();
    const audit: AuditEntry[] = [];
    const clusters = new Set<string>();
    const leaders = storyLeaders(rows, entities, moves);
    for (const row of rows) {
      if (row.clusterId && clusters.has(row.clusterId)) continue;
      if (row.clusterId) clusters.add(row.clusterId);
      if (leaders.has(row.id) && leaders.get(row.id) !== row.id) continue;
      const event: EngineEvent = {
        id: row.id, type: row.type, severity: row.severity,
        entityInstrumentIds: entities.filter((entity) => entity.eventId === row.id).map((entity) => entity.instrumentId),
        factors: moves.filter((move) => move.eventId === row.id),
      };
      const metadata = { ...row, publishedAt: row.publishedAt.toISOString() };
      const threshold = organization.materialityThresholdPct;
      const matches = clientLines.flatMap(({ person, lines }) => {
        const match = matchEvent(event, lines, portfolio.tags, portfolio.factorMap, threshold);
        return match ? [{ person, lines, match }] : [];
      });

      async function addCard(clientId: string | null, scope: CardPromptInput["scope"], match: MatchResult, lines: LookthroughLine[]) {
        const key = `${row.id}:${clientId ?? ""}`;
        retained.add(key);
        const byFactor = new Map<string, string[]>();
        for (const line of lines) {
          const id = line.underlyingInstrumentId;
          if (!id) continue;
          for (const { factorId } of portfolio.tags.get(id) ?? []) {
            byFactor.set(factorId, [...(byFactor.get(factorId) ?? []), id]);
          }
        }
        const analogues = findAnalogues({
          event: { ...event, publishedAt: metadata.publishedAt }, pastEvents: past, heldByFactor: byFactor, prices: series,
        });
        const factors = event.factors.flatMap(({ factorId, direction }) => {
          const factor = portfolio.factorMap.get(factorId);
          return factor ? [{ slug: factor.slug, name: factor.name, direction }] : [];
        });
        const args = {
          orgId, event: metadata, scope, exposureInr: match.exposureInr, exposurePct: match.exposurePct,
          touched: match.touched, analogues, factors,
        };
        const previous = oldCards.get(key);
        // A fingerprint avoids repeated model calls while keeping changed exposure current.
        // Dates are left out so the daily demo date roll keeps model-written text.
        const signature = hashInput([CARD_PROMPT_VERSION, args.event.title, args.event.summary, scope, args.touched,
          args.analogues.map((item) => ({ ...item, date: undefined })), args.factors]);
        if (previous && (previous.body as { match_signature?: string }).match_signature === signature) return;
        const card = await buildImpactCard({
          ...args, useLlm: false, audit: async (entry) => { audit.push(entry); },
        });
        nextCards.push({ ...card, clientId, eventId: row.id, orgId, body: { ...card.body, match_signature: signature } });
      }

      if (organization.type !== "individual" && matches.some(({ match }) => match.isMaterial) && totalValue(book) > 0) {
        const combined = matchEvent(event, book, portfolio.tags, portfolio.factorMap, threshold);
        const material = matches.filter(({ match }) => match.isMaterial).sort((a, b) => b.match.exposurePct - a.match.exposurePct);
        const topClients = material.slice(0, 3).map(({ person, match }) => ({ name: person.name, exposure_pct: Math.round(match.exposurePct * 10) / 10 }));
        if (combined) await addCard(null, {
          kind: "org", affectedClients: material.length, totalClients: clientLines.length, touchedClients: matches.length, topClients,
        }, combined, book);
      }
      for (const { person, lines, match } of [...matches].sort((a, b) => b.match.exposurePct - a.match.exposurePct)) {
        nextImpacts.push({
          orgId, eventId: row.id, clientId: person.id, exposureInr: match.exposureInr,
          exposurePct: match.exposurePct, matchedVia: match.matchedVia, isMaterial: match.isMaterial, details: match.touched,
        });
        if (match.isMaterial) await addCard(person.id, { kind: "client", clientName: person.name }, match, lines);
      }
    }

    const retainedImpacts = new Set(nextImpacts.map((row) => `${row.eventId}:${row.clientId}`));
    const oldImpacts = await tx.select({ id: impacts.id, clientId: impacts.clientId, eventId: impacts.eventId })
      .from(impacts).where(and(eq(impacts.orgId, orgId), inArray(impacts.eventId, ids)));
    const staleImpacts = oldImpacts.filter((row) => !retainedImpacts.has(`${row.eventId}:${row.clientId}`)).map((row) => row.id);
    const staleCards = existing.filter((row) => !retained.has(`${row.eventId}:${row.clientId ?? ""}`)).map((row) => row.id);
    if (staleImpacts.length) await tx.delete(impacts).where(inArray(impacts.id, staleImpacts));
    if (staleCards.length) await tx.delete(impactCards).where(inArray(impactCards.id, staleCards));
    for (let i = 0; i < nextImpacts.length; i += 200) {
      await tx.insert(impacts).values(nextImpacts.slice(i, i + 200)).onConflictDoUpdate({
        target: [impacts.eventId, impacts.clientId],
        set: {
          exposureInr: sql`excluded.exposure_inr`, exposurePct: sql`excluded.exposure_pct`,
          matchedVia: sql`excluded.matched_via`, details: sql`excluded.details`, isMaterial: sql`excluded.is_material`,
        },
      });
    }
    for (let i = 0; i < nextCards.length; i += 100) {
      await tx.insert(impactCards).values(nextCards.slice(i, i + 100)).onConflictDoUpdate({
        target: [impactCards.orgId, impactCards.eventId, impactCards.clientId],
        set: {
          body: sql`excluded.body`, model: sql`excluded.model`, promptVersion: sql`excluded.prompt_version`,
          compliancePassed: sql`excluded.compliance_passed`, fallbackUsed: sql`excluded.fallback_used`,
        },
      });
    }
    for (let i = 0; i < audit.length; i += 150) {
      await tx.insert(llmAuditLog).values(audit.slice(i, i + 150));
    }
    return { impacts: nextImpacts.length, cards: retained.size };
  });
}

export async function matchEvents() {
  const db = getDb();
  // Any fund that slipped past an import hook still gets an estimated look-through before matching.
  await refreshEstimates();
  const workspaces = await db.select({ id: orgs.id }).from(orgs);
  const counts = { impacts: 0, cards: 0, narrated: 0 };
  for (const { id } of workspaces) {
    const result = await matchWorkspace(id);
    counts.impacts += result.impacts;
    counts.cards += result.cards;
    counts.narrated += result.narrated;
  }
  await db.update(events).set({ status: "matched" }).where(eq(events.status, "classified"));
  return counts;
}
