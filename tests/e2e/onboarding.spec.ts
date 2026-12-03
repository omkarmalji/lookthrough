import { randomBytes } from "node:crypto";
import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import "../../lib/env-load";
import { getDb, closeDb } from "../../lib/db/client";
import { memberships, orgs, profiles } from "../../lib/db/schema";
import { createSupabaseAdmin } from "../../lib/supabase/admin";

test.use({ trace: "off", screenshot: "off", video: "off" });

test("new investor creates an isolated workspace with sample holdings", async ({ page }) => {
  test.skip(process.env.E2E_WRITES !== "true", "Opt in to provisioning a temporary Supabase demo account.");
  test.setTimeout(80_000);
  const wait = { timeout: 25_000 };
  const admin = createSupabaseAdmin();
  const email = `lookthrough-qa-${Date.now()}@example.net`;
  const password = randomBytes(24).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw new Error("Could not provision the temporary test account.");
  const user = data.user;
  const db = getDb();
  try {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/onboarding$/, wait);
    await expect(page.getByRole("radio", { name: "Investor" })).toBeChecked();
    await page.getByRole("button", { name: "Start with demo data" }).click();
    await expect(page).toHaveURL(/\/app$/, wait);
    await expect(page.getByRole("heading", { name: /portfolio since yesterday/ })).toBeVisible(wait);
    const membership = await db.query.memberships.findFirst({ where: eq(memberships.userId, user.id) });
    expect(membership?.orgId).toBeDefined();
    const org = await db.query.orgs.findFirst({ where: eq(orgs.id, membership!.orgId) });
    expect(org).toMatchObject({ type: "individual", isDemo: false });
  } finally {
    try {
      const membership = await db.query.memberships.findFirst({ where: eq(memberships.userId, user.id) });
      if (membership) {
        const org = await db.query.orgs.findFirst({ where: eq(orgs.id, membership.orgId) });
        if (org && !org.isDemo) await db.delete(orgs).where(eq(orgs.id, org.id));
      }
      await db.delete(profiles).where(eq(profiles.userId, user.id));
    } finally {
      await admin.auth.admin.deleteUser(user.id);
      await closeDb();
    }
  }
});
