import { STRICT_ADDENDUM, STYLE_RULES } from "./shared";
import type { CardPromptInput } from "./card";

export const NOTE_PROMPT_VERSION = "note-v2";

export interface NotePromptInput {
  clientFirstName: string;
  event: CardPromptInput["event"] & { createdByOrgId: string | null };
  exposureInr: number;
  exposurePct: number;
  touched: { name: string; via: string[]; exposure_inr: number; exposure_pct: number }[];
}

export function noteSystemPrompt(strict: boolean): string {
  return `Summarise the public market event in two or three sentences using the source only.
${STYLE_RULES}
Place the summary in what_happened.${strict ? `\n${STRICT_ADDENDUM}` : ""}`;
}
