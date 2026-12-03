import { z } from "zod";

export const MatchedViaSchema = z.enum(["direct", "lookthrough", "factor"]);

/** The full impact card. Numbers come from the engine; the LLM writes only the three narrative fields. */
export const ImpactCardBody = z.object({
  headline: z.string().max(90),
  what_happened: z.string(),
  why_it_touches_you: z.string(),
  touched_holdings: z.array(
    z.object({
      name: z.string(),
      via: z.array(z.string()),
      exposure_inr: z.number(),
      exposure_pct: z.number(),
      matched_via: MatchedViaSchema,
      factor: z.string().optional(),
      direction: z.enum(["positive", "negative", "mixed"]).optional(),
      reviewed: z.boolean().optional(),
    }),
  ),
  total_exposure_inr: z.number(),
  total_exposure_pct: z.number(),
  factors: z.array(z.object({ slug: z.string(), name: z.string(), direction: z.enum(["up", "down", "uncertain"]) })),
  analogues: z.array(
    z.object({
      event_title: z.string(),
      date: z.string(),
      median_move_5d_pct: z.number().nullable(),
      median_move_20d_pct: z.number().nullable(),
      n_companies: z.number(),
    }),
  ),
  sources: z.array(z.object({ name: z.string(), url: z.string().nullable(), published_at: z.string() })),
  disclaimer: z.string(),
  /** Org-level cards (firm view): how many clients the event touches. */
  affected_clients: z.number().optional(),
  total_clients: z.number().optional(),
  /** Org-level: clients touched at any size, and the most exposed material clients. */
  touched_clients: z.number().optional(),
  top_clients: z.array(z.object({ name: z.string(), exposure_pct: z.number() })).optional(),
  /** Rupee exposure split by the tagged sensitivity of each holding to the moved factor. */
  sensitivity: z.object({ positive: z.number(), negative: z.number(), mixed: z.number(), named: z.number() }).optional(),
});
export type ImpactCardBody = z.infer<typeof ImpactCardBody>;

/** What the writing model returns for a card. */
export const CardNarrative = z.object({
  headline: z.string().describe("Neutral headline, at most 90 characters"),
  what_happened: z.string().describe("2 to 3 sentences of facts from the source only"),
  why_it_touches_you: z.string().describe("1 to 2 neutral sentences using the computed numbers"),
});
export type CardNarrative = z.infer<typeof CardNarrative>;

/** What the fast model returns when classifying an event. */
export const EventClassification = z.object({
  severity: z.number().int(),
  factors: z.array(
    z.object({
      slug: z.string(),
      direction: z.enum(["up", "down", "uncertain"]),
      magnitude: z.number().int(),
    }),
  ),
  entities: z.array(
    z.object({
      name: z.string(),
      isin: z.string().nullable(),
      nse_symbol: z.string().nullable(),
    }),
  ),
  is_india_relevant: z.boolean(),
  reason: z.string(),
});
export type EventClassification = z.infer<typeof EventClassification>;

/** Constituents pulled out of pasted factsheet text. */
export const ConstituentExtraction = z.object({
  constituents: z.array(
    z.object({
      name: z.string(),
      isin: z.string().nullable(),
      weight_pct: z.number(),
    }),
  ),
});
export type ConstituentExtraction = z.infer<typeof ConstituentExtraction>;

/** Draft client note body. */
export const ClientNoteDraft = z.object({
  body_md: z.string().describe("Markdown note: greeting, what happened, how it touches their portfolio, neutral close"),
});
export type ClientNoteDraft = z.infer<typeof ClientNoteDraft>;

/** Suggested factor tags for one company. */
export const TagSuggestion = z.object({
  tags: z.array(
    z.object({
      factor_slug: z.string(),
      direction: z.enum(["positive", "negative", "mixed"]),
      strength: z.number().int(),
      rationale: z.string(),
      confidence: z.number(),
    }),
  ),
});
export type TagSuggestion = z.infer<typeof TagSuggestion>;
