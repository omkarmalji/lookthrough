import { DISCLAIMER } from "@/lib/compliance/disclaimer";
import { stripDashes } from "@/lib/compliance/guard";
import type { Analogue } from "@/lib/engine/analogues";
import type { TouchedHolding } from "@/lib/engine/matching";
import type { AuditSink } from "./audit";
import { generateStructured, models } from "./client";
import { guardedGenerate } from "./narrate";
import { CARD_PROMPT_VERSION, cardSystemPrompt, cardUserPrompt, type CardPromptInput } from "./prompts/card";
import { CardNarrative, ImpactCardBody } from "./schemas";
import { templateCard } from "./templates";

export async function buildImpactCard(input: {
  orgId: string;
  event: CardPromptInput["event"] & { sourceUrl: string | null; createdByOrgId: string | null };
  scope: CardPromptInput["scope"];
  exposureInr: number;
  exposurePct: number;
  touched: TouchedHolding[];
  factors: ImpactCardBody["factors"];
  analogues: Analogue[];
  audit?: AuditSink;
  useLlm?: boolean;
}) {
  const touched = input.touched.map((holding) => {
    const { factors: tags } = holding;
    const tag = tags?.[0];
    return {
      exposure_inr: holding.exposure_inr,
      exposure_pct: holding.exposure_pct,
      matched_via: holding.matched_via,
      name: stripDashes(holding.name),
      via: holding.via.map(stripDashes),
      factor: tag && stripDashes(tag.name),
      direction: tag?.direction,
      reviewed: tags?.every((item) => item.reviewed),
    };
  });
  const factors = input.factors.map((factor) => ({ ...factor, name: stripDashes(factor.name) }));
  const sensitivity = { positive: 0, negative: 0, mixed: 0, named: 0 };
  for (const holding of touched) sensitivity[holding.direction ?? "named"] += holding.exposure_inr;
  const prompt: CardPromptInput = {
    event: input.event,
    scope: input.scope,
    totalExposureInr: input.exposureInr,
    totalExposurePct: input.exposurePct,
    touched,
    factors,
  };
  const model = models.write();
  const user = cardUserPrompt(input.event);
  const template = templateCard(prompt);
  const narrative = await guardedGenerate({
    purpose: "impact_card", orgId: input.orgId, model, promptVersion: CARD_PROMPT_VERSION,
    input: user, sourceTitles: [input.event.title], audit: input.audit,
    generate: async (strict) => {
      if (input.useLlm === false || input.event.createdByOrgId !== null || input.event.type === "manual") return null;
      const publicNarrative = await generateStructured({ model, system: cardSystemPrompt(strict), user, schema: CardNarrative });
      return publicNarrative ? { ...template, ...publicNarrative } : null;
    },
    template: () => template,
  });
  const body = ImpactCardBody.parse({
    ...narrative.output,
    headline: narrative.output.headline.length > 90 ? `${narrative.output.headline.slice(0, 89).trimEnd()}…` : narrative.output.headline,
    touched_holdings: touched,
    total_exposure_inr: input.exposureInr,
    total_exposure_pct: input.exposurePct,
    factors,
    analogues: input.analogues.map((analogue) => ({ ...analogue, event_title: stripDashes(analogue.event_title) })),
    sources: [{ name: stripDashes(input.event.sourceName), url: input.event.sourceUrl, published_at: input.event.publishedAt }],
    disclaimer: DISCLAIMER,
    sensitivity,
    ...(input.scope.kind === "org" && {
      affected_clients: input.scope.affectedClients, total_clients: input.scope.totalClients,
      touched_clients: input.scope.touchedClients, top_clients: input.scope.topClients?.map((c) => ({ ...c, name: stripDashes(c.name) })),
    }),
  });
  return {
    body, model: narrative.model, promptVersion: CARD_PROMPT_VERSION,
    compliancePassed: narrative.compliancePassed, fallbackUsed: narrative.fallbackUsed,
  };
}
