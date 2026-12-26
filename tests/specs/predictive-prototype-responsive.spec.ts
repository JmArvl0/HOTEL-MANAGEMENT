import { expect, test } from "@playwright/test";

test("Owner forecast prototype controls work without page overflow", async ({ page }) => {
  await page.goto("/prototypes/predictive-analytics");
  await expect(page.getByRole("heading", { name: "Predictive Analytics" })).toBeVisible();

  await page.getByRole("button", { name: "Switch to dark preview" }).click();
  await expect(page.getByRole("button", { name: "Switch to light preview" })).toBeVisible();
  await page.getByRole("button", { name: "Switch to light preview" }).click();

  for (const label of ["Demand & rates", "Housekeeping", "Inventory", "Maintenance", "Seasonal", "Accuracy", "Occupancy"]) {
    const tab = page.getByRole("tab", { name: label });
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true");
    await expect(page.getByRole("tabpanel", { name: label })).toBeVisible();
  }

  for (const label of [/Sun Dec 27/, /Mon Dec 28/, /Tue Dec 29/, /Wed Dec 30/, /Thu Dec 31/, /Fri Jan 1/, /Sat Jan 2/]) {
    const night = page.getByRole("button", { name: label });
    await night.click();
    await expect(night).toHaveAttribute("aria-pressed", "true");
  }

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
  const targets = await page.locator("main button").evaluateAll(buttons => buttons.map(button => {
    const { width, height } = button.getBoundingClientRect();
    return { name: button.getAttribute("aria-label") ?? button.textContent?.trim(), width, height };
  }));
  expect(targets.filter(target => target.width < 44 || target.height < 44)).toEqual([]);
});
