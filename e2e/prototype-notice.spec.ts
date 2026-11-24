import { test, expect, type Page } from "@playwright/test";
import { ACCOUNTS, expectAccessible, signInToDashboard } from "./helpers";

const NOTICE = "This is a prototype site for a DS4550 senior project. Do NOT enter your TN Tech credentials.";

async function expectNoticeAtTop(page: Page) {
  const notice = page.getByRole("complementary", { name: "Prototype notice" });
  await expect(notice).toHaveText(NOTICE);
  await expect(notice).toHaveCSS("background-color", "rgb(155, 28, 28)");
  await expect(notice).toHaveCSS("color", "rgb(255, 255, 255)");
  const width = page.viewportSize()!.width;
  const box = (await notice.boundingBox())!;
  expect(box.x).toBe(0);
  expect(box.y).toBe(0);
  expect(box.width).toBe(width);
  // Nothing scrolls sideways, even at 320px.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
}

test("signed-out visitors see the prototype notice and the password warning", async ({ page }) => {
  await page.goto("/login");
  await expectNoticeAtTop(page);
  await expect(page.getByLabel("Password", { exact: true })).toHaveAccessibleDescription("Do NOT use your TN Tech account password.");
  await expectAccessible(page);

  await page.setViewportSize({ width: 320, height: 800 });
  await expectNoticeAtTop(page);

  for (const path of ["/forgot-password", "/privacy", "/accessibility"]) {
    await page.goto(path);
    await expectNoticeAtTop(page);
    await expectAccessible(page);
  }
});

for (const role of ["STUDENT", "SUPERVISOR", "ADMIN"] as const) {
  test(`${role.toLowerCase()} sees the prototype notice above the header when signed in`, async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto("/login");
    await expectAccessible(page);
    await signInToDashboard(page, ACCOUNTS[role]);
    await expectNoticeAtTop(page);
    const notice = (await page.getByRole("complementary", { name: "Prototype notice" }).boundingBox())!;
    const header = (await page.getByRole("banner").boundingBox())!;
    expect(header.y).toBeCloseTo(notice.y + notice.height, 0);
    await expectAccessible(page);
  });
}
