"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireUser } from "@/lib/auth/session";
import { flags } from "@/lib/env";
import { createWorkspace } from "@/lib/db/queries/workspaces";
import { matchWorkspace } from "@/lib/jobs/match-events";

const fields = z.object({
  type: z.enum(["individual", "pms", "ria"]),
  name: z.string().trim().max(120),
  sebiRegNo: z.string().trim().max(80),
}).refine(({ type, name }) => type === "individual" || name.length > 0);

export async function startWorkspace(form: FormData) {
  const user = await requireUser();
  const result = fields.safeParse(Object.fromEntries(form));
  if (!result.success) redirect("/onboarding?error=details");
  const { name, type, sebiRegNo } = result.data;
  const useDemo = flags.demoMode() && form.get("start") === "demo";
  const workspace = await createWorkspace(user.id, user.email?.split("@")[0] ?? "", {
    type, name: type === "individual" ? "My portfolio" : name,
    sebiRegNo: type === "individual" ? null : sebiRegNo || null,
  }, useDemo);
  if (workspace.copied && workspace.orgId) await matchWorkspace(workspace.orgId, false);
  redirect(workspace.copied || !workspace.created ? "/app" : "/app/import");
}
