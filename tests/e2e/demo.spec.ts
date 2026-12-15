import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("lookthrough-demo-tour", "done"));
});

test("firm sign-in, event detail and accessible briefing PDF", async ({ page }) => {
  await page.goto("/app");
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/demo");
  await expect(page).toHaveURL(/\/app$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: /events? touched/ })).toBeVisible();
  await expect.poll(() => page.getByRole("article").count()).toBeGreaterThanOrEqual(5);
  const today = await new AxeBuilder({ page }).analyze();
  expect(today.violations.filter((item) => item.impact === "serious" || item.impact === "critical")).toEqual([]);

  await page.getByRole("link", { name: /Brent crude (rises|climbs|jumps|up|gains|increases)/i }).first().click();
  await expect(page).toHaveURL(/\/app\/events\//, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Affected clients" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Touched holdings" })).toBeVisible();
  await page.goto("/app/events?q=Brent&type=&factor=&severity=&scope=all&from=&to=");
  await expect(page.getByRole("link", { name: /Brent crude (rises|climbs|jumps|up|gains|increases)/i }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: /HDFC Bank files/i })).toHaveCount(0);

  await page.goto("/app/briefing");
  await expect(page.getByRole("heading", { name: "Daily briefing" })).toBeVisible();
  const briefing = await new AxeBuilder({ page }).analyze();
  expect(briefing.violations.filter((item) => item.impact === "serious" || item.impact === "critical")).toEqual([]);
  const pdf = await page.request.get("/api/briefing");
  expect(pdf.ok()).toBe(true);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
});

test("investor sees holdings paths and cannot access Admin", async ({ page }) => {
  await page.goto("/demo?mode=investor");
  await expect(page).toHaveURL(/\/app$/, { timeout: 20_000 });
  await expect(page.getByRole("heading", { name: /portfolio since yesterday/ })).toBeVisible();
  await page.getByRole("link", { name: /HDFC Bank files/i }).click();
  await expect(page).toHaveURL(/\/app\/events\//, { timeout: 20_000 });
  await expect(page.getByRole("table").first().getByText(/HDFC Bank via Parag Parikh Flexi Cap Fund/)).toBeVisible();
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/app$/, { timeout: 20_000 });
});
