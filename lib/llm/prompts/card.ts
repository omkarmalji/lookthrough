import { STRICT_ADDENDUM, STYLE_RULES } from "./shared";
import { formatInrShort, formatPct } from "@/lib/format/money";

export const CARD_PROMPT_VERSION = "card-v3";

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
  return `You write the narrative part of an "impact card" that shows how a market event touches an investor's holdings.
${STYLE_RULES}
Fields:
- headline: neutral, at most 90 characters, no exclamation marks.
- what_happened: 2 to 3 sentences describing the event using only the source text.
- why_it_touches_you: 1 to 2 sentences explaining which holdings are touched and how much money that is, using the computed numbers exactly as given. Mention look-through paths (for example "HDFC Bank via Parag Parikh Flexi Cap") when relevant. For the firm view, say how many clients are above the threshold and name the most exposed clients.${strict ? `\n${STRICT_ADDENDUM}` : ""}`;
}

export function cardUserPrompt(input: CardPromptInput): string {
  const touched = input.touched
    .slice(0, 8)
    .map(
      (t) =>
        `- ${t.name}: ${formatInrShort(t.exposure_inr)} (${formatPct(t.exposure_pct)}), matched ${t.matched_via}${t.factor ? ` via factor ${t.factor}` : ""}, held through ${t.via.join("; ")}`,
    )
    .join("\n");
  const scope =
    input.scope.kind === "client"
      ? `Portfolio of: ${input.scope.clientName}. Total exposure ${formatInrShort(input.totalExposureInr)}, ${formatPct(input.totalExposurePct)} of the portfolio.`
      : `Firm view: ${input.scope.affectedClients} of ${input.scope.totalClients} clients are above the materiality threshold${input.scope.touchedClients && input.scope.touchedClients > input.scope.affectedClients ? ` (${input.scope.touchedClients} touched at any size)` : ""}. Combined exposure ${formatInrShort(input.totalExposureInr)}, ${formatPct(input.totalExposurePct)} of assets across the book.${input.scope.topClients?.length ? ` Most exposed: ${input.scope.topClients.map((c) => `${c.name} ${formatPct(c.exposure_pct)}`).join(", ")}.` : ""}`;
  return `<source>
Title: ${input.event.title}
Type: ${input.event.type}
Source: ${input.event.sourceName}
Published: ${input.event.publishedAt}
Summary: ${input.event.summary ?? "(none)"}
</source>
<computed>
${scope}
Factors moved: ${input.factors.map((f) => `${f.name} (${f.direction})`).join(", ") || "none"}
Touched holdings:
${touched || "- none"}
</computed>`;
}
