import { STRICT_ADDENDUM, STYLE_RULES } from "./shared";

export const CARD_PROMPT_VERSION = "card-v4";

export interface CardPromptInput {
  event: { title: string; summary: string | null; sourceName: string; type: string; publishedAt: string };
  scope: { kind: "client"; clientName: string } | {
    kind: "org"; affectedClients: number; totalClients: number; touchedClients?: number;
    topClients?: { name: string; exposure_pct: number }[];
  };
  totalExposureInr: number;
  totalExposurePct: number;
  touched: { name: string; via: string[]; exposure_inr: number; exposure_pct: number; matched_via: string; factor?: string }[];
  factors: { name: string; direction: string }[];
}

export function cardSystemPrompt(strict: boolean): string {
  return `You summarise a public market event for an impact card.
${STYLE_RULES}
Fields:
- headline: neutral, at most 90 characters, no exclamation marks.
- what_happened: 2 to 3 sentences describing the event using only the source text.${strict ? `\n${STRICT_ADDENDUM}` : ""}`;
}

export function cardUserPrompt(event: CardPromptInput["event"]): string {
  return `<source>
Title: ${event.title}
Type: ${event.type}
Source: ${event.sourceName}
Published: ${event.publishedAt}
Summary: ${event.summary ?? "(none)"}
</source>`;
}
