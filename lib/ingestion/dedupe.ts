import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { events } from "@/lib/db/schema";
import type { Source } from "./normalize";

export async function ingestSources(sources: Source[]) {
  const now = new Date();
  const since = new Date(now.valueOf() - 24 * 60 * 60_000);
  const enabled = sources.filter((source) => source.enabled());
  const result = await Promise.allSettled(enabled.map((source) => source.fetch(since)));
  const failures: string[] = [];
  let added = 0;
  let observed = 0;
  const db = getDb();
  for (const [index, response] of result.entries()) {
    const source = enabled[index];
    if (response.status === "rejected") {
      // A malformed endpoint must not prevent other sources from being ingested.
      failures.push(source.id);
      continue;
    }
    observed += response.value.length;
    for (const item of response.value) {
      let row;
      try { row = source.normalize(item); } catch { continue; }
      if (row.publishedAt > now) continue;
      added += await db.transaction(async (tx) => {
        if (row.type === "news") {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext('lookthrough-news-clusters'))`);
          const [nearby] = await tx.select({ id: events.id, clusterId: events.clusterId }).from(events)
            .where(and(eq(events.type, "news"), isNull(events.createdByOrgId),
              gte(events.publishedAt, new Date(row.publishedAt.valueOf() - 24 * 60 * 60_000)),
              sql`${events.publishedAt} <= ${new Date(row.publishedAt.valueOf() + 24 * 60 * 60_000)}`,
              sql`extensions.similarity(${events.title}, ${row.title}) > 0.6`,
            )).orderBy(desc(sql`extensions.similarity(${events.title}, ${row.title})`)).limit(1);
          if (nearby) {
            const clusterId = nearby.clusterId ?? randomUUID();
            if (!nearby.clusterId) await tx.update(events).set({ clusterId }).where(eq(events.id, nearby.id));
            return (await tx.insert(events).values({ ...row, clusterId }).onConflictDoNothing().returning()).length;
          }
        }
        return (await tx.insert(events).values(row).onConflictDoNothing().returning()).length;
      });
    }
  }
  return { added, observed, sources: enabled.length, skipped: sources.length - enabled.length, failures };
}
