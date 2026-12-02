"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, requireFirm } from "@/lib/auth/session";
import { saveManualEvent } from "@/lib/db/queries/manual-events";
import { matchWorkspace } from "@/lib/jobs/match-events";

export async function createScenario(scope: "admin" | "firm", form: FormData) {
  if (scope !== "admin" && scope !== "firm") return { ok: false, message: "Invalid event scope." };
  let orgId: string | null = null;
  if (scope === "admin") await requireAdmin();
  else orgId = (await requireFirm()).org.id;
  const parsed = z.object({
    title: z.string().trim().min(4).max(200),
    summary: z.string().trim().min(10).max(1000),
    sourceUrl: z.url({ protocol: /^https?$/ }).optional(),
    severity: z.coerce.number().int().min(1).max(3),
    factorId: z.uuid().optional(),
    instrumentId: z.uuid().optional(),
    direction: z.enum(["up", "down", "uncertain"]),
  }).refine((input) => input.factorId || input.instrumentId).safeParse(Object.fromEntries(
    [...form.entries()].filter(([, value]) => value !== ""),
  ));
  if (!parsed.success) return { ok: false, message: "Provide a title, description, and at least one factor or company." };
  let id: string;
  try { id = await saveManualEvent(orgId, parsed.data); } catch (error) {
    return { ok: false, message: error instanceof Error && !("query" in error) ? error.message : "Could not save this scenario." };
  }
  if (orgId) await matchWorkspace(orgId, false);
  revalidatePath("/app", "layout");
  return { ok: true, id, message: orgId ? "Scenario added. Impact cards have been refreshed." : "Scenario added. Run Match and refresh cards or Run all from Admin." };
}
