"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireWorkspace } from "@/lib/auth/session";
import { withUser } from "@/lib/db/client";
import { markCard } from "@/lib/db/queries/events";

export async function updateCard(form: FormData) {
  const { user, org } = await requireWorkspace();
  const input = z.object({ id: z.uuid(), action: z.enum(["pin", "unpin", "see", "unsee"]) }).safeParse(Object.fromEntries(form));
  if (!input.success) return;
  await withUser(user.id, (tx) => markCard(tx, org.id, input.data.id, input.data.action));
  revalidatePath("/app", "layout");
}
