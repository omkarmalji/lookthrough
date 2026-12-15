import { and, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { events, impactCards } from "@/lib/db/schema";
import { stripDashes } from "@/lib/compliance/guard";
import { generateStructured, LlmRateLimitError, llmAvailable, models } from "./client";
import { guardedGenerate } from "./narrate";
import { CARD_PROMPT_VERSION, cardSystemPrompt, cardUserPrompt } from "./prompts/card";
import { CardNarrative, ImpactCardBody } from "./schemas";

/**
 * Rewrites template card narratives with the model, outside any database
 * transaction. Cards for `preferEventId` go first, then firm-level cards, the newest events and the
 * largest exposures. Stops at the first rate limit so free tiers degrade to
 * templates instead of stalling a request.
 */
export async function upgradeCardNarratives(orgId: string | null, limit: number, preferEventId?: string) {
  const counts = { attempted: 0, upgraded: 0, rateLimited: false };
  if (!llmAvailable() || limit <= 0) return counts;
  const db = getDb();
  const rows = await db.select({ card: impactCards, event: events })
    .from(impactCards)
    .innerJoin(events, eq(events.id, impactCards.eventId))
    .where(and(orgId ? eq(impactCards.orgId, orgId) : undefined, eq(impactCards.model, "template"),
      isNull(events.createdByOrgId), ne(events.type, "manual")))
    .orderBy(
      ...(preferEventId ? [sql`${impactCards.eventId} <> ${preferEventId}`] : []),
      sql`${impactCards.clientId} is not null`, desc(events.publishedAt), desc(sql`(${impactCards.body}->>'total_exposure_pct')::float`))
    .limit(limit);

  const model = models.write();
  for (const row of rows) {
    const parsed = ImpactCardBody.safeParse(row.card.body);
    if (!parsed.success) continue;
    const body = parsed.data;
    const user = cardUserPrompt({ ...row.event, publishedAt: row.event.publishedAt.toISOString() });
    counts.attempted++;
    const narrative = await guardedGenerate({
      purpose: "impact_card", orgId: row.card.orgId, model, promptVersion: CARD_PROMPT_VERSION,
      input: user, sourceTitles: [row.event.title],
      generate: async (strict) => {
        try {
          return await generateStructured({ model, system: cardSystemPrompt(strict), user, schema: CardNarrative });
        } catch (error) {
          if (error instanceof LlmRateLimitError) counts.rateLimited = true;
          throw error;
        }
      },
      template: () => ({ headline: body.headline, what_happened: body.what_happened }),
    });
    if (narrative.fallbackUsed) {
      if (counts.rateLimited) break;
      continue;
    }
    const headline = narrative.output.headline.length > 90 ? `${narrative.output.headline.slice(0, 89).trimEnd()}…` : narrative.output.headline;
    await db.update(impactCards).set({
      body: { ...(row.card.body as object), ...narrative.output, headline: stripDashes(headline) },
      model: narrative.model, promptVersion: CARD_PROMPT_VERSION, compliancePassed: true, fallbackUsed: false,
    }).where(and(eq(impactCards.id, row.card.id), eq(impactCards.model, "template")));
    counts.upgraded++;
  }
  return counts;
}
