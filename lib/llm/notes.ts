import { generateStructured, models } from "./client";
import { guardedGenerate } from "./narrate";
import { cardUserPrompt } from "./prompts/card";
import { NOTE_PROMPT_VERSION, noteSystemPrompt, type NotePromptInput } from "./prompts/note";
import { CardNarrative } from "./schemas";
import { templateNote } from "./templates";
import type { AuditSink } from "./audit";

const NoteEventSummary = CardNarrative.pick({ what_happened: true });

export async function generateClientNote(orgId: string, input: NotePromptInput, audit?: AuditSink) {
  const model = models.write();
  const user = cardUserPrompt(input.event);
  return guardedGenerate({
    purpose: "client_note", orgId, model, promptVersion: NOTE_PROMPT_VERSION, input: user,
    sourceTitles: [input.event.title], audit,
    generate: async (strict) => {
      if (input.event.createdByOrgId !== null || input.event.type === "manual") return null;
      const summary = await generateStructured({ model, system: noteSystemPrompt(strict), user, schema: NoteEventSummary });
      return summary ? templateNote(input, summary.what_happened) : null;
    },
    template: () => templateNote(input),
  });
}
