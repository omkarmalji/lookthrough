"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireFirm } from "@/lib/auth/session";
import { DEMO_READ_ONLY, isSampleWorkspace } from "@/lib/auth/demo";
import { withUser } from "@/lib/db/client";
import { draftClientNotes } from "@/lib/db/queries/notes";
import { clientNotes } from "@/lib/db/schema";
import { stripDashes } from "@/lib/compliance/guard";

export async function draftNotes(form: FormData) {
  const workspace = await requireFirm();
  const data = z.object({ event: z.uuid(), clients: z.array(z.uuid()).min(1).max(25) }).safeParse({
    event: form.get("event"), clients: [...new Set(form.getAll("client"))],
  });
  if (!data.success) {
    const event = z.uuid().safeParse(form.get("event"));
    redirect(event.success ? `/app/notes?event=${event.data}&error=selection` : "/app/notes?error=selection");
  }
  const notes = await draftClientNotes(workspace, data.data.event, data.data.clients);
  if (!notes.length) redirect(`/app/notes?event=${data.data.event}&error=selection`);
  revalidatePath("/app/notes");
  redirect(notes.length === 1 ? `/app/notes/${notes[0]}` : "/app/notes?drafted=yes");
}

export async function saveNote(form: FormData) {
  const { user, org } = await requireFirm();
  if (isSampleWorkspace(org)) return DEMO_READ_ONLY;
  const data = z.object({ id: z.uuid(), body: z.string().trim().min(1).max(12_000), status: z.enum(["draft", "final"]) }).safeParse(Object.fromEntries(form));
  if (!data.success) return { ok: false, message: "Enter note text of 12,000 characters or fewer." };
  const { id, body, status } = data.data;
  const result = await withUser(user.id, (tx) => tx.update(clientNotes).set({ bodyMd: stripDashes(body), status, updatedAt: new Date() })
    .where(and(eq(clientNotes.id, id), eq(clientNotes.orgId, org.id))).returning({ id: clientNotes.id }));
  if (!result.length) return { ok: false, message: "This note is unavailable." };
  revalidatePath("/app/notes");
  return { ok: true, message: status === "final" ? "Marked final." : "Draft saved." };
}
