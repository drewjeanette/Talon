import { test, expect } from "@playwright/test";
import { ACCOUNTS, expectAccessible, openStudentCategory, signInToDashboard } from "./helpers";

// Student tables fit their card on tablet and desktop like the admin view, instead of scrolling sideways.
test("student timecard and pay stub tables fit their cards without a horizontal scroll bar", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "Phones keep a scrolling table, as the admin view does.");
  test.setTimeout(60_000);
  await signInToDashboard(page, ACCOUNTS.STUDENT);
  await expectAccessible(page);

  for (const title of ["Past Timecards", "Pay Stubs"]) {
    await openStudentCategory(page, title);
    const category = page.locator("details.student-category[open]");
    await category.locator("details").evaluateAll((items) => items.forEach((item) => { (item as HTMLDetailsElement).open = true; }));
    await expect(category.locator(".table-scroll").first()).toBeVisible();

    for (const width of [1280, 900, 700]) {
      await page.setViewportSize({ width, height: 900 });
      const overflowing = await page.locator(".dashboard--student .table-scroll").evaluateAll((regions) =>
        regions.filter((region) => region.checkVisibility() && region.scrollWidth > region.clientWidth + 1).length);
      expect(overflowing, `${title} at ${width}px`).toBe(0);
    }
    await expectAccessible(page);
    await page.setViewportSize({ width: 1280, height: 900 });
  }
});
