import { generateStructured, models } from "./client";
import { guardedGenerate } from "./narrate";
import { NOTE_PROMPT_VERSION, noteSystemPrompt, noteUserPrompt, type NotePromptInput } from "./prompts/note";
import { ClientNoteDraft } from "./schemas";
import { templateNote } from "./templates";
import type { AuditSink } from "./audit";

export async function generateClientNote(orgId: string, input: NotePromptInput, audit?: AuditSink) {
  const model = models.write();
  const user = noteUserPrompt(input);
  return guardedGenerate({
    purpose: "client_note", orgId, model, promptVersion: NOTE_PROMPT_VERSION, input: user,
    sourceTitles: [input.event.title], audit,
    generate: (strict) => generateStructured({ model, system: noteSystemPrompt(strict), user, schema: ClientNoteDraft }),
    template: () => templateNote(input),
  });
}
