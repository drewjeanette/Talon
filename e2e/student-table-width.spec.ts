import { test, expect } from "@playwright/test";
import { ACCOUNTS, expectAccessible, openStudentCategory, signInToDashboard } from "./helpers";

test("student past timecard tables fit their cards on tablet and desktop", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === "mobile", "The timecard layout uses a scrolling table on phones.");
  test.setTimeout(60_000);
  await signInToDashboard(page, ACCOUNTS.STUDENT);
  await expectAccessible(page);

  await openStudentCategory(page, "Past Timecards");
  const category = page.locator("details.student-category[open]");
  await category.locator("details").evaluateAll(items => items.forEach(item => { (item as HTMLDetailsElement).open = true; }));
  const regions = category.locator(".table-scroll");
  await expect(regions.first()).toBeVisible();

  for (const width of [1280, 900, 700]) {
    await page.setViewportSize({ width, height: 900 });
    const overflowing = await regions.evaluateAll(items =>
      items.filter(item => item.checkVisibility() && item.scrollWidth > item.clientWidth + 1).length);
    expect(overflowing, `Past Timecards at ${width}px`).toBe(0);
  }
  await expectAccessible(page);
});

test("student pay stub values stay aligned and unbroken", async ({ page }, testInfo) => {
  await page.goto("/login");
  await expectAccessible(page);
  await signInToDashboard(page, ACCOUNTS.STUDENT);
  await openStudentCategory(page, "Pay Stubs");
  const history = page.getByRole("list", { name: "Pay stub history" });
  const summary = history.getByRole("listitem").first().locator(".student-pay-stubs__summary");
  await expect(summary.locator("dt")).toHaveText(["Pay date", "Rate", "Gross pay", "Status"]);
  const mobile = testInfo.project.name === "mobile";

  for (const width of mobile ? [390, 320] : [1280, 900, 700]) {
    await page.setViewportSize({ width, height: 900 });
    const layout = await summary.locator("dd").evaluateAll(values => values.map(value => {
      const range = document.createRange();
      range.selectNodeContents(value);
      const lines = new Set(Array.from(range.getClientRects(), rect => rect.top)).size;
      return { top: value.getBoundingClientRect().top, lines };
    }));
    expect(layout.map(value => value.lines), `Wrapped values at ${width}px`).toEqual([1, 1, 1, 1]);
    expect(new Set(layout.map(value => value.top)).size, `Rows at ${width}px`).toBe(mobile ? 2 : 1);
    expect(await history.evaluate(list => list.scrollWidth <= list.clientWidth + 1)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await expectAccessible(page);
  await page.getByRole("region", { name: "My Pay Stubs", exact: true }).screenshot({
    path: testInfo.outputPath(mobile ? "student-pay-stubs-phone.png" : "student-pay-stubs-tablet.png"),
  });
});
