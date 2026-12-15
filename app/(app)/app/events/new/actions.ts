"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireAdmin, requireFirm } from "@/lib/auth/session";
import { DEMO_READ_ONLY, isSampleWorkspace } from "@/lib/auth/demo";
import { saveManualEvent } from "@/lib/db/queries/manual-events";
import { matchWorkspace } from "@/lib/jobs/match-events";
import { upgradeCardNarratives } from "@/lib/llm/upgrade-cards";
import { getDb } from "@/lib/db/client";
import { factors } from "@/lib/db/schema";
import { generateStructured, llmAvailable, models } from "@/lib/llm/client";
import { classifySystemPrompt, classifyUserPrompt } from "@/lib/llm/prompts/classify";
import { EventClassification } from "@/lib/llm/schemas";
import { safeFact } from "@/lib/llm/templates";

export async function createScenario(scope: "admin" | "firm", form: FormData) {
  if (scope !== "admin" && scope !== "firm") return { ok: false, message: "Invalid event scope." };
  let orgId: string | null = null;
  if (scope === "admin") await requireAdmin();
  else {
    const { org } = await requireFirm();
    if (isSampleWorkspace(org)) return DEMO_READ_ONLY;
    orgId = org.id;
  }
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

/**
 * Reads a plain-English scenario and proposes factors, direction, severity and
 * named companies for the form. The user reviews every field before saving.
 */
export async function suggestScenario(scope: "admin" | "firm", title: string, summary: string) {
  if (scope === "admin") await requireAdmin();
  else if (isSampleWorkspace((await requireFirm()).org)) return DEMO_READ_ONLY;
  const input = z.object({ title: z.string().trim().min(4).max(200), summary: z.string().trim().max(1000) }).safeParse({ title, summary });
  if (!input.success) return { ok: false as const, message: "Write a short title first." };
  if (!llmAvailable()) return { ok: false as const, message: "AI is not connected. Choose factors below." };
  try {
    const factorList = await getDb().select().from(factors);
    const known = new Set(factorList.map((factor) => factor.slug));
    const ask = () => generateStructured({
      model: models.fast(), schema: EventClassification, maxTokens: 1200,
      system: classifySystemPrompt(factorList),
      user: classifyUserPrompt({ title: input.data.title, summary: input.data.summary || null, sourceName: "Scenario", type: "manual" }),
    });
    let result = await ask();
    // The fast model occasionally returns an empty reading; one retry is cheap.
    if (result && !result.factors.some((factor) => known.has(factor.slug)) && !result.entities.length) result = await ask();
    if (!result) return { ok: false as const, message: "AI is not connected. Choose factors below." };
    return {
      ok: true as const,
      factors: result.factors.filter((factor) => known.has(factor.slug)).slice(0, 4),
      severity: Math.max(1, Math.min(3, Math.round(result.severity))),
      entities: result.entities.slice(0, 5),
      reason: safeFact(result.reason, ""),
    };
  } catch {
    return { ok: false as const, message: "AI could not read this scenario. Choose factors below." };
  }
}
