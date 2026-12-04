import { test, expect } from "@playwright/test";
import { ACCOUNTS, expectAccessible, openAdminTool, openSupervisorTool, signInToDashboard } from "./helpers";

for (const role of ["ADMIN", "SUPERVISOR"] as const) {
  test(`${role.toLowerCase()} approvals open from the overview and fit without horizontal scrolling`, async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.route("**/api/notifications/todos", route => route.fulfill({ json: [
      { key: "corrections", label: "Review time corrections", detail: "A correction needs review.", count: 1, target: "approvals", since: null },
    ] }));
    await page.route("**/api/timeclock/correction-requests/pending", route => route.fulfill({ json: [{
      id: 1,
      timeEntryId: null,
      requestedClockIn: "2026-12-01T18:00:00Z",
      requestedClockOut: "2026-12-01T21:00:00Z",
      reason: "Forgot to clock in",
      submittedAt: "2026-12-02T00:00:00Z",
      user: { id: 2, firstName: "Chris", lastName: "Student", preferredName: null, fullName: "Chris Student" },
    }] }));
    await page.goto("/login");
    await expectAccessible(page);
    await signInToDashboard(page, ACCOUNTS[role]);
    const openApprovals = () => role === "ADMIN"
      ? openAdminTool(page, "Time Entry Approvals")
      : openSupervisorTool(page, "Time Entry Approvals");
    const queue = page.locator(".approval-queue");
    const back = page.getByRole("button", { name: "Back to Overview", exact: true });
    const trigger = role === "ADMIN" ? page.locator("#admin-approvals-trigger") : page.locator("#supervisor-approvals-trigger");
    const sectionBar = page.locator(role === "ADMIN" ? ".admin-section-bar" : ".supervisor-section-bar");
    await page.getByRole("button", { name: /Review time corrections/ }).click();
    await expect(page.locator("#approvals-heading")).toBeFocused();
    await expect(sectionBar).toBeInViewport({ ratio: 0.98 });
    await back.click();
    await expect(queue).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(trigger).toBeInViewport({ ratio: 0.98 });
    await openApprovals();
    await expect(sectionBar).toBeInViewport({ ratio: 0.98 });
    await expect(queue.getByRole("rowheader").first()).toBeVisible();

    if (role === "SUPERVISOR" && testInfo.project.name === "desktop") {
      const overview = (await page.locator(".supervisor-organizer").boundingBox())!;
      const panel = (await queue.boundingBox())!;
      expect(panel.x).toBeCloseTo(overview.x, 0);
      expect(panel.width).toBeCloseTo(overview.width, 0);
    }
    if (testInfo.project.name === "mobile") {
      await page.setViewportSize({ width: 320, height: 740 });
      await expect(queue.locator(".approval-queue__cell-label").filter({ hasText: /^Requested shift$/ })).toBeVisible();
    }
    for (const approvalType of ["time entry", "time correction"]) {
      await expect(queue.getByRole("button", { name: new RegExp(`^Approve ${approvalType} for`) }).first()).toBeVisible();
      await expect(queue.getByRole("button", { name: new RegExp(`^Deny ${approvalType} for`) }).first()).toBeVisible();
    }
    expect(await queue.evaluate(panel => {
      const regions = Array.from(panel.querySelectorAll('[role="region"]'));
      return regions.length === 2 && regions.every(region => {
        if (region.scrollWidth > region.clientWidth) return false;
        return Array.from(region.querySelectorAll("button")).every(button => {
          const bounds = button.getBoundingClientRect();
          return bounds.left >= 0 && bounds.right <= window.innerWidth;
        });
      });
    })).toBe(true);
    await queue.getByRole("button", { name: /^Deny time entry for/ }).first().click();
    const denial = queue.locator(".approval-rejection-form");
    await expect(denial.getByRole("textbox", { name: "Reason for denial" })).toBeVisible();
    expect(await denial.evaluate(form => {
      const cell = form.closest("td")!.getBoundingClientRect();
      const bounds = form.getBoundingClientRect();
      return bounds.left >= cell.left && bounds.right <= cell.right;
    })).toBe(true);
    await expectAccessible(page);
    await denial.getByRole("button", { name: "Cancel", exact: true }).click();

    for (const empty of [false, true]) {
      if (empty) {
        await page.route(/\/api\/timeclock\/(pending|correction-requests\/pending)$/, route => route.fulfill({ json: [] }));
        await page.reload();
        await openApprovals();
        await expect(queue.getByRole("rowheader")).toHaveCount(0);
        await expect(queue).toContainText("There are no regular time entries waiting for approval.");
        await expect(queue).toContainText("There are no missed-punch or correction requests waiting for approval.");
      }
      const columns = await queue.locator("table").evaluateAll(tables => tables.map(table => {
        const start = table.getBoundingClientRect().left;
        return Array.from(table.querySelectorAll("thead th"), heading => {
          const rect = heading.getBoundingClientRect();
          return { left: rect.left - start, width: rect.width };
        });
      }));
      expect(columns).toHaveLength(2);
      expect(columns[0]).toHaveLength(6);
      if (testInfo.project.name === "desktop") {
        for (let i = 0; i < 6; i++) {
          expect(Math.abs(columns[0][i].left - columns[1][i].left)).toBeLessThan(1);
          expect(Math.abs(columns[0][i].width - columns[1][i].width)).toBeLessThan(1);
        }
      }
      await expectAccessible(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
      await queue.screenshot({ path: testInfo.outputPath(`aligned-${empty ? "empty" : "populated"}-approvals.png`) });
    }
  });
}
