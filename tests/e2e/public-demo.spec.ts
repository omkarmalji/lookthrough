import { expect, test } from "@playwright/test";
import { eq } from "drizzle-orm";
import "../../lib/env-load";
import { closeDb, getDb } from "../../lib/db/client";
import { clients, orgs } from "../../lib/db/schema";

test.afterAll(closeDb);

test("the public demo opens sample data only and the private workspace stays behind a password", async ({ page }) => {
  test.skip(process.env.E2E_PUBLIC_DEMO !== "true", "Requires the public demo entry flag.");
  const admin = await page.request.get("/admin", { maxRedirects: 0 });
  expect(admin.status()).toBe(307);
  expect(admin.headers().location).toMatch(/\/login$/);
  const app = await page.request.get("/app", { maxRedirects: 0 });
  expect(app.headers().location).toMatch(/\/login$/);

  await page.addInitScript(() => localStorage.setItem("lookthrough-demo-tour", "done"));
  await page.goto("/demo?next=/app/portfolio");
  await expect(page).toHaveURL(/\/app\/portfolio$/, { timeout: 25_000 });
  await expect(page.getByRole("heading", { name: "Portfolio", exact: true })).toBeVisible();
  await expect(page.getByText("Sample Capital PMS", { exact: true }).first()).toBeVisible();

  // Removing /demo from the address must not reach a real workspace.
  const [real] = await getDb().select({ id: clients.id }).from(clients)
    .innerJoin(orgs, eq(orgs.id, clients.orgId)).where(eq(orgs.isDemo, false)).limit(1);
  if (real) {
    await page.goto(`/app/clients/${real.id}`);
    await expect(page.getByText(/not found|unavailable/i).first()).toBeVisible({ timeout: 25_000 });
  }

  await page.getByRole("button", { name: "Investor demo", exact: true }).click();
  await expect(page.getByRole("button", { name: "Firm demo", exact: true })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByRole("link", { name: "Admin", exact: true })).toHaveCount(0);
});
