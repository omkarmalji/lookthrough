import { and, desc, eq, gte, inArray, ne } from "drizzle-orm";
import { withUser } from "@/lib/db/client";
import { events, impactCards, impacts } from "@/lib/db/schema";
import { loadPortfolioData } from "./portfolio";
import { eventInWorkspace } from "./events";
import { computeExposure } from "@/lib/engine/exposure";
import { addDaysIso, istDateString, startOfIstDay } from "@/lib/format/dates";
import { ImpactCardBody } from "@/lib/llm/schemas";

type Scope = { user: { id: string }; org: { id: string; isDemo: boolean } };

export async function getClientPortfolio({ user, org }: Scope, clientId?: string) {
  const data = await withUser(user.id, (tx) => loadPortfolioData(tx, org.id, org.isDemo));
  const client = clientId ? data.people.find((person) => person.id === clientId) : data.people[0];
  const rows = data.valued.filter(({ portfolio }) => portfolio.clientId === client?.id);
  const exposure = computeExposure(data.expand(rows), data.instrumentMap, data.tags, data.factorMap);
  return { client, rows, exposure, estimated: data.estimatedFunds(rows), people: data.people, quotes: data.quotes };
}

export async function getClientsDirectory({ user, org }: Scope) {
  return withUser(user.id, async (tx) => {
    const [data, recent] = await Promise.all([
      loadPortfolioData(tx, org.id, org.isDemo),
      tx.select().from(events).where(and(
        eventInWorkspace(org.id),
        gte(events.publishedAt, startOfIstDay(addDaysIso(istDateString(), -13))),
        ne(events.status, "ignored"),
      )).orderBy(desc(events.publishedAt)).limit(80),
    ]);
    const ids = recent.map((event) => event.id);
    const matches = ids.length ? await tx.select().from(impacts).where(and(
      eq(impacts.orgId, org.id), inArray(impacts.eventId, ids),
    )) : [];
    const week = startOfIstDay(addDaysIso(istDateString(), -6));
    const inWeek = new Set(recent.filter((event) => event.publishedAt >= week).map((event) => event.id));
    const clients = data.people.map((client) => {
      const rows = data.valued.filter(({ portfolio }) => portfolio.clientId === client.id);
      const summary = computeExposure(data.expand(rows), data.instrumentMap, data.tags, data.factorMap);
      return {
        ...client, total: summary.totalInr, factors: summary.factors.slice(0, 3),
        eventsThisWeek: matches.filter((item) => item.clientId === client.id && inWeek.has(item.eventId)).length,
      };
    });
    const touched = new Set(matches.map((impact) => impact.eventId));
    return { clients, recent: recent.filter((event) => touched.has(event.id)), matches };
  });
}

export async function getClientCards({ user, org }: Scope, clientId: string) {
  return withUser(user.id, async (tx) => {
    const rows = await tx.select({ card: impactCards, event: events }).from(impactCards)
      .innerJoin(events, eq(events.id, impactCards.eventId)).where(and(
        eq(impactCards.orgId, org.id), eq(impactCards.clientId, clientId), eventInWorkspace(org.id), ne(events.status, "ignored"),
      )).orderBy(desc(events.publishedAt)).limit(30);
    return rows.flatMap(({ card, event }) => {
      const parsed = ImpactCardBody.safeParse(card.body);
      return parsed.success ? [{ ...card, body: parsed.data, event }] : [];
    });
  });
}

export type ClientPortfolio = Awaited<ReturnType<typeof getClientPortfolio>>;
