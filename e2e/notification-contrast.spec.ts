import { test, expect } from "@playwright/test";
import { ACCOUNTS, expectAccessible, mockAccountTheme, signInToDashboard } from "./helpers";

for (const theme of ["light", "dark"] as const) {
  test(`student notification dismiss remains readable on hover and keyboard focus in ${theme} mode`, async ({ page }, testInfo) => {
    await mockAccountTheme(page, theme);
    let notices = [{
      id: 99001, type: "TIME_CORRECTION_APPROVED", title: "Time correction approved",
      body: "Your time correction was approved.", senderName: "Sabrina",
    }, {
      id: 99002, type: "TIME_CORRECTION_REJECTED", title: "Time correction denied",
      body: "Your time correction was denied.", senderName: "Sabrina",
    }];
    let finishDismiss!: () => void;
    const dismissResponse = new Promise<void>(resolve => { finishDismiss = resolve; });
    let rejectDismiss = true;
    await page.route("**/api/notifications", route => route.fulfill({ json: notices }));
    await page.route("**/api/notifications/99001", route => {
      notices = notices.filter(notice => notice.id !== 99001);
      return route.fulfill({ json: { success: true } });
    });
    await page.route("**/api/notifications/99002", async route => {
      await dismissResponse;
      if (rejectDismiss) {
        rejectDismiss = false;
        await route.fulfill({ status: 503, json: { error: "Try again later." } });
        return;
      }
      notices = [];
      await route.fulfill({ json: { success: true } });
    });
    if (testInfo.project.name === "mobile") await page.setViewportSize({ width: 320, height: 900 });
    await page.goto("/login");
    await expectAccessible(page);
    await signInToDashboard(page, ACCOUNTS.STUDENT);
    const updates = page.getByRole("region", { name: "Time request updates", exact: true });
    const clock = page.getByRole("region", { name: "Web Clock", exact: true });
    const timecard = page.getByRole("region", { name: "Current Timecard", exact: true });
    const dismiss = updates.getByRole("button", { name: "Dismiss time correction approved update", exact: true });
    await expect(dismiss).toBeVisible();
    const clockWithUpdates = (await clock.boundingBox())!;
    const updatesBounds = (await updates.boundingBox())!;
    const fullWidth = (await timecard.boundingBox())!.width;
    if (testInfo.project.name === "desktop") {
      expect(updatesBounds.y).toBeCloseTo(clockWithUpdates.y);
      expect(updatesBounds.x).toBeGreaterThan(clockWithUpdates.x + clockWithUpdates.width);
      expect(clockWithUpdates.width).toBeLessThan(fullWidth);
    } else {
      expect(updatesBounds.y).toBeGreaterThan(clockWithUpdates.y + clockWithUpdates.height);
      expect(clockWithUpdates.width).toBeCloseTo(fullWidth);
    }
    await expectAccessible(page);
    // Mobile browsers can retain this hover state after a touch interaction.
    await dismiss.hover();
    await expectAccessible(page);
    await dismiss.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(dismiss).toBeFocused();
    await expect(dismiss).toHaveCSS("outline-style", "solid");
    await expectAccessible(page);
    await updates.screenshot({ path: testInfo.outputPath(`notification-hover-${theme}.png`) });
    await dismiss.click();
    await expect(updates.getByRole("listitem")).toHaveCount(1);
    await expect(page.getByRole("status").filter({ hasText: "Time request update dismissed." })).toHaveCount(1);
    expect((await clock.boundingBox())!.width).toBeCloseTo(clockWithUpdates.width);

    const finalDismiss = updates.getByRole("button", { name: "Dismiss time correction denied update", exact: true });
    try {
      await finalDismiss.focus();
      await page.keyboard.press("Enter");
      await expect(updates).toHaveCount(0);
      expect((await clock.boundingBox())!.width).toBeCloseTo(fullWidth);
      await expect(clock.getByRole("heading", { name: "Web Clock" })).toBeFocused();
    } finally {
      finishDismiss();
    }
    await expect(updates.getByRole("status")).toHaveText("Could not dismiss this update. Please try again.");
    expect((await clock.boundingBox())!.width).toBeCloseTo(clockWithUpdates.width);
    await finalDismiss.click();
    await expect(updates).toHaveCount(0);
    expect((await clock.boundingBox())!.width).toBeCloseTo(fullWidth);
    await expect(page.getByRole("status").filter({ hasText: "Time request update dismissed." })).toHaveCount(1);
    await expectAccessible(page);
  });
}
