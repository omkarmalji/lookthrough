import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { getDb, withUser } from "@/lib/db/client";
import { clientNotes, clients, events, impactCards, llmAuditLog } from "@/lib/db/schema";
import type { AuditEntry } from "@/lib/llm/audit";
import { generateClientNote } from "@/lib/llm/notes";
import { ImpactCardBody } from "@/lib/llm/schemas";
import { eventInWorkspace } from "./events";

type Scope = { user: { id: string }; org: { id: string } };

function selectNotes(orgId: string) {
  return and(eq(clientNotes.orgId, orgId), eq(clients.orgId, orgId));
}

export async function getNotes({ user, org }: Scope) {
  return withUser(user.id, (tx) => tx.select({ note: clientNotes, client: clients, event: events }).from(clientNotes)
    .innerJoin(clients, eq(clients.id, clientNotes.clientId))
    .leftJoin(events, and(eq(events.id, clientNotes.eventId), eventInWorkspace(org.id)))
    .where(selectNotes(org.id)).orderBy(desc(clientNotes.updatedAt)).limit(100));
}

export async function getNote({ user, org }: Scope, noteId: string) {
  return withUser(user.id, async (tx) => {
    const [row] = await tx.select({ note: clientNotes, client: clients, event: events }).from(clientNotes)
      .innerJoin(clients, eq(clients.id, clientNotes.clientId))
      .leftJoin(events, and(eq(events.id, clientNotes.eventId), eventInWorkspace(org.id)))
      .where(and(selectNotes(org.id), eq(clientNotes.id, noteId))).limit(1);
    return row ?? null;
  });
}

export async function draftClientNotes(scope: Scope, eventId: string, clientIds: string[]) {
  const inputs = await withUser(scope.user.id, (tx) => tx.select({
    body: impactCards.body, client: clients, event: events,
  }).from(impactCards)
    .innerJoin(clients, and(eq(clients.id, impactCards.clientId), eq(clients.orgId, impactCards.orgId)))
    .innerJoin(events, eq(events.id, impactCards.eventId))
    .where(and(eq(impactCards.orgId, scope.org.id), eq(impactCards.eventId, eventId),
      inArray(impactCards.clientId, clientIds), eventInWorkspace(scope.org.id), ne(events.status, "ignored"))));
  const results: string[] = [];
  for (const input of inputs) {
    const body = ImpactCardBody.safeParse(input.body);
    if (!body.success) continue;
    const { client, event } = input;
    const noteId = await getDb().transaction(async (tx) => {
      const key = `${scope.org.id}:${event.id}:${client.id}`;
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 2))`);
      const existing = await tx.query.clientNotes.findFirst({ where: and(
        eq(clientNotes.orgId, scope.org.id), eq(clientNotes.clientId, client.id), eq(clientNotes.eventId, event.id),
      ), orderBy: desc(clientNotes.updatedAt) });
      if (existing) return existing.id;
      const audit: AuditEntry[] = [];
      const draft = await generateClientNote(scope.org.id, {
        clientFirstName: client.name.trim().split(/\s+/)[0] ?? "",
        event: { ...event, publishedAt: event.publishedAt.toISOString() },
        exposureInr: body.data.total_exposure_inr, exposurePct: body.data.total_exposure_pct,
        touched: body.data.touched_holdings,
      }, async (entry) => { audit.push(entry); });
      if (audit.length) await tx.insert(llmAuditLog).values(audit);
      const [note] = await tx.insert(clientNotes).values({
        orgId: scope.org.id, clientId: client.id, eventId: event.id,
        bodyMd: draft.output.body_md, model: draft.model, fallbackUsed: draft.fallbackUsed,
      }).returning({ id: clientNotes.id });
      return note.id;
    });
    results.push(noteId);
  }
  return results;
}
