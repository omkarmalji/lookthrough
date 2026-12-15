import { and, desc, eq, exists, gte, inArray, isNull, lt, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { withUser, type Tx } from "@/lib/db/client";
import { clients, eventFactors, events, factors, impactCards, impacts } from "@/lib/db/schema";
import type { TouchedHolding } from "@/lib/engine/matching";
import { addDaysIso, istDateString, startOfIstDay } from "@/lib/format/dates";
import { ImpactCardBody } from "@/lib/llm/schemas";

type Scope = { user: { id: string }; org: { id: string; type: string } };
const published = (now = new Date()) => and(ne(events.status, "ignored"), lt(events.publishedAt, now));
export const eventInWorkspace = (orgId: string) => or(isNull(events.createdByOrgId), eq(events.createdByOrgId, orgId));
const defaultScope = (firm: boolean) => firm ? isNull(impactCards.clientId) : sql`${impactCards.clientId} is not null`;

function parseCard(row: { card: typeof impactCards.$inferSelect; event: typeof events.$inferSelect }) {
  const parsed = ImpactCardBody.safeParse(row.card.body);
  return parsed.success ? [{ ...row.card, body: parsed.data, event: row.event }] : [];
}

export async function getToday({ user, org }: Scope) {
  const now = new Date();
  const firm = org.type !== "individual";
  const start = startOfIstDay(firm ? now : addDaysIso(istDateString(now), -1));
  return withUser(user.id, async (tx) => {
    const condition = and(eventInWorkspace(org.id), published(now), gte(events.publishedAt, start));
    const [rows, recent, people] = await Promise.all([
      tx.select({ card: impactCards, event: events }).from(impactCards).innerJoin(events, eq(impactCards.eventId, events.id))
        .where(and(eq(impactCards.orgId, org.id), defaultScope(firm), condition)),
      tx.select().from(events).where(and(eventInWorkspace(org.id), published(now), gte(events.publishedAt, startOfIstDay(addDaysIso(istDateString(now), -7)))))
        .orderBy(desc(events.publishedAt)).limit(25),
      tx.select({ id: clients.id }).from(clients).where(eq(clients.orgId, org.id)),
    ]);
    const cards = rows.flatMap(parseCard).sort((a, b) =>
      b.body.total_exposure_pct - a.body.total_exposure_pct || b.event.severity - a.event.severity,
    );
    const cardEventIds = [...new Set(cards.map((card) => card.eventId))];
    const related = cardEventIds.length ? await tx.select().from(impacts).where(and(
      eq(impacts.orgId, org.id), inArray(impacts.eventId, cardEventIds),
    )) : [];
    const affected = new Set(related.filter((row) => row.isMaterial).map((row) => row.clientId)).size;
    const byInstrument = new Map<string, number>();
    for (const row of related) {
      if (!Array.isArray(row.details)) continue;
      for (const item of row.details as TouchedHolding[]) {
        byInstrument.set(item.instrumentId, item.exposure_pct);
      }
    }
    const investorPct = [...byInstrument.values()].reduce((sum, pct) => sum + pct, 0);
    const additional = recent.filter((event) => !cardEventIds.includes(event.id)).slice(0, 4);
    return { cards, additional, affected, clientCount: people.length, investorPct, eventCount: cardEventIds.length, now };
  });
}

export const feedFilters = z.object({
  q: z.string().trim().max(100).optional(),
  type: z.enum(["corporate_filing", "regulatory", "macro", "news", "geopolitical", "manual"]).optional(),
  factor: z.string().max(80).optional(),
  severity: z.enum(["1", "2", "3"]).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  scope: z.enum(["portfolio", "all"]).optional(),
  page: z.coerce.number().int().min(1).max(200).optional(),
});

export const EVENTS_PER_PAGE = 30;

export async function getEvents({ user, org }: Scope, query: z.infer<typeof feedFilters>) {
  return withUser(user.id, async (tx) => {
    const search = query.q?.replace(/[\\%_]/g, "\\$&");
    const touched = tx.select({ id: impacts.id }).from(impacts).where(and(eq(impacts.eventId, events.id), eq(impacts.orgId, org.id)));
    const hasFactor = tx.select({ id: eventFactors.factorId }).from(eventFactors)
      .innerJoin(factors, eq(factors.id, eventFactors.factorId))
      .where(and(eq(eventFactors.eventId, events.id), query.factor ? eq(factors.slug, query.factor) : undefined));
    const [rows, tags] = await Promise.all([
      tx.select({ event: events, touches: sql<boolean>`exists (${touched})` }).from(events).where(and(
        eventInWorkspace(org.id), published(),
        query.scope === "all" ? undefined : exists(touched),
        query.type ? eq(events.type, query.type) : undefined,
        query.severity ? eq(events.severity, Number(query.severity)) : undefined,
        query.factor ? exists(hasFactor) : undefined,
        query.from ? gte(events.publishedAt, startOfIstDay(query.from)) : undefined,
        query.to ? lt(events.publishedAt, startOfIstDay(addDaysIso(query.to, 1))) : undefined,
        search ? sql`(${events.title} ilike ${`%${search}%`} or ${events.title} operator(extensions.%) ${query.q})` : undefined,
      )).orderBy(desc(events.publishedAt), desc(events.id)).limit(EVENTS_PER_PAGE + 1).offset(((query.page ?? 1) - 1) * EVENTS_PER_PAGE),
      tx.select().from(factors).orderBy(factors.name),
    ]);
    return { rows: rows.slice(0, EVENTS_PER_PAGE), tags, hasMore: rows.length > EVENTS_PER_PAGE, page: query.page ?? 1 };
  });
}

export async function getEvent({ user, org }: Scope, eventId: string, clientId?: string) {
  return withUser(user.id, async (tx) => {
    const [event] = await tx.select().from(events).where(and(eq(events.id, eventId), eventInWorkspace(org.id), published()));
    if (!event) return null;
    const firm = org.type !== "individual";
    const [cardRows, affected, moves] = await Promise.all([
      tx.select().from(impactCards).where(and(
        eq(impactCards.orgId, org.id), eq(impactCards.eventId, eventId),
        clientId ? eq(impactCards.clientId, clientId) : defaultScope(firm),
      )),
      tx.select({ impact: impacts, client: clients, cardId: impactCards.id }).from(impacts)
        .innerJoin(clients, and(eq(clients.id, impacts.clientId), eq(clients.orgId, impacts.orgId)))
        .leftJoin(impactCards, and(eq(impactCards.clientId, clients.id), eq(impactCards.eventId, eventId), eq(impactCards.orgId, org.id)))
        .where(and(eq(impacts.eventId, eventId), eq(impacts.orgId, org.id)))
        .orderBy(desc(impacts.exposurePct)),
      tx.select({ factor: factors, direction: eventFactors.direction }).from(eventFactors)
        .innerJoin(factors, eq(factors.id, eventFactors.factorId)).where(eq(eventFactors.eventId, eventId)),
    ]);
    return { event, card: cardRows.flatMap((card) => parseCard({ card, event }))[0], affected, moves };
  });
}

export async function markCard(tx: Tx, orgId: string, id: string, action: "pin" | "unpin" | "see" | "unsee") {
  const changes = action === "pin" || action === "unpin" ? { pinned: action === "pin" } : { seenAt: action === "see" ? new Date() : null };
  await tx.update(impactCards).set(changes).where(and(eq(impactCards.orgId, orgId), eq(impactCards.id, id)));
}
