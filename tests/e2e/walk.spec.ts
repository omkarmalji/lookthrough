import { expect, test } from "@playwright/test";
import "../../lib/env-load";

test.use({ trace: "off", screenshot: "off", video: "off" });

for (const edition of [
  { name: "desktop light", dark: false, width: 1366, height: 900 },
  { name: "desktop dark", dark: true, width: 1366, height: 900 },
  { name: "mobile light", dark: false, width: 390, height: 844 },
  { name: "mobile dark", dark: true, width: 390, height: 844 },
]) {
  test(`workspace and admin page walk, ${edition.name}`, async ({ page }) => {
    test.skip(process.env.E2E_FULL_WALK !== "true", "Opt in to checking all demo routes.");
    test.setTimeout(240_000);
    await page.setViewportSize({ width: edition.width, height: edition.height });
    await page.addInitScript((theme) => localStorage.setItem("theme", theme), edition.dark ? "dark" : "light");
    await page.goto("/login");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.getByText("Sign in with an email instead").click();
    await page.getByLabel("Email").fill("admin@demo.local");
    const password = process.env.DEMO_ADMIN_PASSWORD;
    if (!password) throw new Error("Set a dedicated demo admin password.");
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/app$/, { timeout: 25_000 });
    const event = await page.getByRole("link", { name: /Brent crude (rises|climbs|jumps|up|gains|increases)/i }).first().getAttribute("href");
    const paths = [
      ["/app", /events? touched/], ["/app/briefing", "Daily briefing"], ["/app/events", "Events"],
      ...(event ? [[event, /Brent crude (rises|climbs|jumps|up|gains|increases)/i]] : []),
      ["/app/events/new", "Create scenario"], ["/app/portfolio", "Portfolio"], ["/app/exposure", "Exposure"],
      ["/app/clients", "Clients"], ["/app/clients?view=heatmap", "Clients"], ["/app/notes", "Client notes"], ["/app/import", "Import holdings"],
      ["/app/settings", "Settings"], ["/admin/jobs", "Jobs"], ["/admin/events/new", "Create shared scenario"],
      ["/admin/tags", "Factor tag review"], ["/admin/factors", "Factors"], ["/admin/instruments", "Instruments"],
      ["/admin/unlisted", "Unlisted price indications"], ["/admin/audit", "Narrative audit"],
    ] as [string, string | RegExp][];
    for (const [route, title] of paths) {
      await page.goto(route, { waitUntil: "domcontentloaded", timeout: 30_000 });
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible({ timeout: 15_000 });
      await expect(page.locator("html")).toHaveClass(new RegExp(`\\b${edition.dark ? "dark" : "light"}\\b`));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), route).toBeLessThanOrEqual(1);
      if (route === "/app" || route === "/app/exposure") {
        await page.screenshot({ path: `.next/preview-${route.split("/").at(-1)}-${edition.name.replace(" ", "-")}.png` });
      }
    }
    await page.goto("/app/clients");
    const link = await page.getByRole("link", { name: "Aarav Mehta", exact: true }).getAttribute("href");
    if (!link) throw new Error("Sample client not found.");
    await page.goto(link);
    await expect(page.getByRole("heading", { level: 1, name: "Aarav Mehta" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Currency and NRI updates" })).toBeVisible();
    await expect(page.getByText(/days held/).first()).toBeVisible();
  });
}
