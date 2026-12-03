import { and, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { clients, events, impactCards } from "@/lib/db/schema";
import { stripDashes } from "@/lib/compliance/guard";
import { generateStructured, LlmRateLimitError, llmAvailable, models } from "./client";
import { guardedGenerate } from "./narrate";
import { CARD_PROMPT_VERSION, cardSystemPrompt, cardUserPrompt, type CardPromptInput } from "./prompts/card";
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
  const rows = await db.select({ card: impactCards, event: events, clientName: clients.name })
    .from(impactCards)
    .innerJoin(events, eq(events.id, impactCards.eventId))
    .leftJoin(clients, eq(clients.id, impactCards.clientId))
    .where(and(orgId ? eq(impactCards.orgId, orgId) : undefined, eq(impactCards.model, "template")))
    .orderBy(
      preferEventId ? sql`${impactCards.eventId} <> ${preferEventId}` : sql`false`,
      sql`${impactCards.clientId} is not null`, desc(events.publishedAt), desc(sql`(${impactCards.body}->>'total_exposure_pct')::float`))
    .limit(limit);

  const model = models.write();
  for (const row of rows) {
    const parsed = ImpactCardBody.safeParse(row.card.body);
    if (!parsed.success) continue;
    const body = parsed.data;
    const scope: CardPromptInput["scope"] = row.card.clientId
      ? { kind: "client", clientName: row.clientName ?? "the client" }
      : {
        kind: "org", affectedClients: body.affected_clients ?? 0, totalClients: body.total_clients ?? 0,
        touchedClients: body.touched_clients, topClients: body.top_clients,
      };
    const prompt: CardPromptInput = {
      event: {
        title: row.event.title, summary: row.event.summary, sourceName: row.event.sourceName,
        type: row.event.type, publishedAt: row.event.publishedAt.toISOString(),
      },
      scope,
      totalExposureInr: body.total_exposure_inr,
      totalExposurePct: body.total_exposure_pct,
      touched: body.touched_holdings,
      factors: body.factors,
    };
    const user = cardUserPrompt(prompt);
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
      template: () => ({ headline: body.headline, what_happened: body.what_happened, why_it_touches_you: body.why_it_touches_you }),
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
