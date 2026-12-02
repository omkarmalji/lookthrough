import { STRICT_ADDENDUM, STYLE_RULES } from "./shared";
import { formatInrShort, formatPct } from "@/lib/format/money";

export const NOTE_PROMPT_VERSION = "note-v1";

export interface NotePromptInput {
  clientFirstName: string;
  firmName: string;
  event: { title: string; summary: string | null; sourceName: string; publishedAt: string };
  exposureInr: number;
  exposurePct: number;
  touched: { name: string; via: string[]; exposure_inr: number; exposure_pct: number }[];
}

export function noteSystemPrompt(strict: boolean): string {
  return `You draft a short client note from a portfolio manager to one client about a market event.
${STYLE_RULES}
Structure in Markdown:
1. Greeting with the client's first name.
2. What happened, in 2 to 3 sentences from the source.
3. How it touches their portfolio, using their numbers exactly as given (a short bullet list of touched holdings is fine).
4. A neutral close that offers to talk it through. No views, no actions, no predictions.
Keep it under 180 words. Do not add a signature or disclaimer; the app adds them.${strict ? `\n${STRICT_ADDENDUM}` : ""}`;
}

export function noteUserPrompt(i: NotePromptInput): string {
  return `<client>First name: ${i.clientFirstName}. Firm: ${i.firmName}.</client>
<source>
Title: ${i.event.title}
Source: ${i.event.sourceName}, ${i.event.publishedAt}
Summary: ${i.event.summary ?? "(none)"}
</source>
<computed>
Total exposure ${formatInrShort(i.exposureInr)}, ${formatPct(i.exposurePct)} of the portfolio.
${i.touched
  .slice(0, 6)
  .map((t) => `- ${t.name}: ${formatInrShort(t.exposure_inr)} (${formatPct(t.exposure_pct)}) through ${t.via.join("; ")}`)
  .join("\n")}
</computed>`;
}
