import { expect, test } from "@playwright/test";

test("public visitors open the sample portfolio without signing in", async ({ page }) => {
  test.skip(process.env.E2E_PUBLIC_DEMO !== "true", "Requires the public demo entry flag.");
  const admin = await page.request.get("/admin", { maxRedirects: 0 });
  expect(admin.status()).toBe(307);
  expect(admin.headers().location).toMatch(/\/login$/);

  await page.goto("/app/portfolio");
  await expect(page).toHaveURL(/\/app\/portfolio$/, { timeout: 25_000 });
  await expect(page.getByRole("heading", { name: "Portfolio", exact: true })).toBeVisible();
  await expect(page.getByText("Demo Capital PMS", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Investor demo", exact: true }).click();
  await expect(page.getByRole("button", { name: "Firm demo", exact: true })).toBeVisible({ timeout: 25_000 });
  await expect(page.getByRole("link", { name: "Admin", exact: true })).toHaveCount(0);
});
