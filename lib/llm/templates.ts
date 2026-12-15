import { guard, stripDashes } from "@/lib/compliance/guard";
import { formatInrShort, formatPct } from "@/lib/format/money";
import type { CardPromptInput } from "./prompts/card";
import type { NotePromptInput } from "./prompts/note";

export function safeFact(value: string, fallback: string): string {
  const clean = stripDashes(value).trim();
  return clean && guard.check(clean).passed ? clean : fallback;
}

export function templateCard(input: CardPromptInput) {
  const title = safeFact(input.event.title, "Market event update");
  const summary = safeFact(input.event.summary ?? "", "");
  const source = safeFact(input.event.sourceName, "the source");
  const value = formatInrShort(input.totalExposureInr);
  const percent = formatPct(input.totalExposurePct);
  const exposure = input.scope.kind === "org"
    ? `${input.scope.affectedClients} of ${input.scope.totalClients} clients are above the materiality threshold. Matched holdings account for ${value} (${percent} of firm assets).`
    : `Matched holdings account for ${value} (${percent} of the portfolio).`;
  const lead = input.touched[0];
  const indirect = lead?.via.find((path) => path !== "Direct");
  const example = lead
    ? safeFact(indirect ? `This includes ${lead.name} via ${indirect}.` : `This includes ${lead.name}.`, "")
    : "";
  return {
    headline: title.length > 90 ? `${title.slice(0, 89).trimEnd()}…` : title,
    what_happened: summary || `Reported by ${source}. See the source for the original announcement.`,
    why_it_touches_you: example ? `${exposure} ${input.scope.kind === "org" && lead ? safeFact(`The largest is ${lead.name} at ${formatInrShort(lead.exposure_inr)} across the book.`, "") : example}` : exposure,
  };
}

export function templateNote(input: NotePromptInput, eventSummary?: string) {
  const greeting = safeFact(input.clientFirstName, "");
  const source = safeFact(input.event.sourceName, "the source");
  const title = safeFact(input.event.title, "Market event update");
  const summary = safeFact(input.event.summary ?? "", "");
  const lines = input.touched.slice(0, 4).map((holding) =>
    safeFact(`- ${holding.name}: ${formatInrShort(holding.exposure_inr)} (${formatPct(holding.exposure_pct)})`, ""),
  ).filter(Boolean);
  return {
    body_md: [
      greeting ? `Hi ${greeting},` : "Hello,",
      `${title}\n\n${eventSummary?.trim() || summary || `Reported by ${source}.`}`,
      `The holdings linked to this event account for ${formatInrShort(input.exposureInr)} (${formatPct(input.exposurePct)} of your portfolio).`,
      lines.join("\n"),
      "Please reach out if you would like to discuss this update.",
    ].filter(Boolean).join("\n\n"),
  };
}
