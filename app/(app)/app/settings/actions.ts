"use server";

import { and, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireWorkspace } from "@/lib/auth/session";
import { DEMO_READ_ONLY, isSampleWorkspace } from "@/lib/auth/demo";
import { withUser } from "@/lib/db/client";
import { clients, holdings, orgs, portfolios, profiles } from "@/lib/db/schema";
import { matchWorkspace } from "@/lib/jobs/match-events";
import { stripDashes } from "@/lib/compliance/guard";

export async function saveSettings(form: FormData) {
  const { user, org, role } = await requireWorkspace();
  if (isSampleWorkspace(org)) return DEMO_READ_ONLY;
  const section = form.get("section");
  const values = Object.fromEntries(form);
  if (section === "profile") {
    const name = z.string().trim().min(1).max(120).safeParse(values.name);
    if (!name.success) return { ok: false, message: "Enter a display name." };
    await withUser(user.id, (db) => db.update(profiles).set({ fullName: stripDashes(name.data) }).where(eq(profiles.userId, user.id)));
  } else if (section === "workspace") {
    if (role !== "owner") return { ok: false, message: "Only a workspace owner can change these settings." };
    const result = z.object({
      name: z.string().trim().min(1).max(120),
      threshold: z.coerce.number().min(0).max(100),
      sebi: z.string().trim().max(80).optional(),
    }).safeParse(values);
    if (!result.success) return { ok: false, message: "Enter a workspace name and a threshold between 0% and 100%." };
    await withUser(user.id, (db) => db.update(orgs).set({
      name: stripDashes(result.data.name), materialityThresholdPct: result.data.threshold, sebiRegNo: result.data.sebi || null,
    }).where(eq(orgs.id, org.id)));
    if (result.data.threshold !== org.materialityThresholdPct) await matchWorkspace(org.id, false);
  } else if (section === "client") {
    const result = z.object({ id: z.uuid(), residency: z.enum(["resident", "nri", "oci"]), country: z.string().trim().length(2).regex(/^[a-z]+$/i) }).safeParse(values);
    if (!result.success) return { ok: false, message: "Select a residency and enter a two-letter country code." };
    await withUser(user.id, (db) => db.update(clients).set({
      residency: result.data.residency, countryCode: result.data.residency === "resident" ? "IN" : result.data.country.toUpperCase(),
    }).where(and(eq(clients.id, result.data.id), eq(clients.orgId, org.id))));
  } else {
    return { ok: false, message: "This setting is unavailable." };
  }
  revalidatePath("/app", "layout");
  return { ok: true, message: "Saved." };
}

export async function saveHoldingRoute(form: FormData) {
  const { user, org } = await requireWorkspace();
  if (isSampleWorkspace(org)) return DEMO_READ_ONLY;
  const result = z.object({
    id: z.uuid(),
    route: z.enum(["repatriable", "non_repatriable", ""]),
    account: z.enum(["NRE", "NRO", "FCNR", ""]),
  }).safeParse(Object.fromEntries(form));
  if (!result.success) return { ok: false, message: "Check the route and account." };
  const { id, route, account } = result.data;
  const updated = await withUser(user.id, (tx) => {
    const nriPortfolios = tx.select({ id: portfolios.id }).from(portfolios)
      .innerJoin(clients, and(eq(clients.id, portfolios.clientId), eq(clients.orgId, portfolios.orgId)))
      .where(and(eq(portfolios.orgId, org.id), inArray(clients.residency, ["nri", "oci"])));
    return tx.update(holdings).set({ nriRoute: route || null, fundingAccount: account || null }).where(and(
      eq(holdings.id, id), eq(holdings.orgId, org.id), inArray(holdings.portfolioId, nriPortfolios),
    )).returning({ id: holdings.id });
  });
  if (!updated.length) return { ok: false, message: "This holding is unavailable." };
  revalidatePath("/app", "layout");
  return { ok: true, message: "Route saved." };
}
