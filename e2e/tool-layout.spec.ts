import { expect, test, type Locator, type Page } from "@playwright/test";
import { ACCOUNTS, expectAccessible, openAdminTool, openSupervisorTool, signInToDashboard } from "./helpers";

const supervisorTools = [
  "Time Entry Approvals", "Student Pay Stubs", "Student Hourly Pay Rates",
  "Payroll Reports", "My Pay Stubs", "My Time Entries",
];
const adminTools = [
  "Time Entry Approvals", "Generate Payroll and Pay Periods", "User Management",
  "Departments & Colleges", "My Pay Stubs",
];

async function expectScreenFit(page: Page, tool: Locator) {
  await expect.poll(() => tool.evaluate((element) => {
    const overflowing = [element, ...element.querySelectorAll<HTMLElement>("*")].filter((child) =>
      child.clientWidth > 1 && child.scrollWidth > child.clientWidth + 1 &&
      /auto|scroll/.test(getComputedStyle(child).overflowX)
    );
    return overflowing.map((child) => child.className);
  })).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
}

for (const role of ["SUPERVISOR", "ADMIN"] as const) {
  test(`${role} tools fit the screen and pay stub actions open from the to-do`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto("/login");
    await expectAccessible(page);
    await signInToDashboard(page, ACCOUNTS[role]);

    const supervisor = role === "SUPERVISOR";
    const tool = page.locator(supervisor ? ".supervisor-tool[open]" : ".dashboard-grid");
    for (const title of supervisor ? supervisorTools : adminTools) {
      await page.setViewportSize({ width: 1366, height: 900 });
      if (supervisor) {
        await openSupervisorTool(page, title);
        const organizer = (await page.locator(".supervisor-organizer").boundingBox())!;
        const bounds = (await tool.boundingBox())!;
        expect(bounds.x).toBeCloseTo(organizer.x, 0);
        expect(bounds.width).toBeCloseTo(organizer.width, 0);
      } else {
        await openAdminTool(page, title);
      }
      await page.waitForLoadState("networkidle");
      if (title === "Student Pay Stubs" || (!supervisor && title === "Time Entry Approvals")) {
        const table = tool.getByRole("table", { name: "Student pay stubs", exact: true });
        await expect(table).toHaveCSS("display", "table");
        await expect(table.getByRole("columnheader", { name: "Actions" })).toBeVisible();
        await expect(table.getByRole("checkbox")).toHaveCount(0);
      }
      for (const width of [1366, 900, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await expectScreenFit(page, tool);
      }
      if (title === "User Management" || title === "Departments & Colleges") {
        await tool.getByRole("button", { name: /^Edit / }).first().click();
        await expectScreenFit(page, tool);
      }
      await expectAccessible(page);
      await page.getByRole("button", { name: "Back to Overview" }).click();
    }

    await page.getByRole("button", { name: /^Review student pay stubs/ }).click();
    await expect(page.getByRole("heading", { name: "Student Pay Stub Review" })).toBeFocused();
    const review = page.getByRole("region", { name: "Student Pay Stub Review", exact: true }).first();
    const approve = review.getByRole("button", { name: /^Approve pay stub for/ }).first();
    const reject = review.getByRole("button", { name: /^Reject pay stub for/ }).first();
    await expect(approve).toBeVisible();
    for (const action of [approve, reject]) {
      const bounds = (await action.boundingBox())!;
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(320);
    }
    await expect(review.getByRole("button", { name: /Flag (a )?question/i })).toHaveCount(0);
    await expect(review.getByRole("checkbox")).toHaveCount(1);
    await expect(review.getByRole("checkbox", { name: "Show reviewed stubs" })).toBeVisible();
    await reject.click();
    await expect(review.getByRole("textbox", { name: "Reason for rejection" })).toBeFocused();
    await expectScreenFit(page, tool);
    await expectAccessible(page);

    await page.goto("/settings");
    const settings = page.getByRole("tablist");
    await expect(settings).toBeVisible();
    await expectScreenFit(page, settings);
    await expectAccessible(page);
  });
}
