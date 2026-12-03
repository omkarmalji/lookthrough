"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireAdmin, requireFirm } from "@/lib/auth/session";
import { saveManualEvent } from "@/lib/db/queries/manual-events";
import { matchWorkspace } from "@/lib/jobs/match-events";
import { upgradeCardNarratives } from "@/lib/llm/upgrade-cards";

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
    factorIds: z.array(z.uuid()).max(20),
    instrumentIds: z.array(z.uuid()).max(20),
    direction: z.enum(["up", "down", "uncertain"]),
  }).refine((input) => input.factorIds.length || input.instrumentIds.length).safeParse({
    ...Object.fromEntries([...form.entries()].filter(([, value]) => value !== "")),
    factorIds: [...new Set(form.getAll("factorId").filter(Boolean))],
    instrumentIds: [...new Set(form.getAll("instrumentId").filter(Boolean))],
  });
  if (!parsed.success) return { ok: false, message: "Provide a title, description, and at least one factor or company." };
  let id: string;
  try { id = await saveManualEvent(orgId, parsed.data); } catch (error) {
    return { ok: false, message: error instanceof Error && !("query" in error) ? error.message : "Could not save this scenario." };
  }
  if (orgId) {
    const workspace = orgId;
    await matchWorkspace(workspace, false);
    // Cards appear at once with templates; the model rewrites the most visible ones after the response.
    after(() => upgradeCardNarratives(workspace, 6, id));
  }
  revalidatePath("/app", "layout");
  return { ok: true, id, message: orgId ? "Scenario added. Impact cards are ready; AI summaries follow within a minute." : "Scenario added. Run Match and refresh cards or Run all from Admin." };
}
