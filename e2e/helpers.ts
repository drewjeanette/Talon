import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

// Demo accounts from server/seed (local test database only).
export const SEED_PASSWORD = "password123";
export const ACCOUNTS = {
  STUDENT: "student",
  SUPERVISOR: "supervisor",
  ADMIN: "admin",
} as const;
export type Role = keyof typeof ACCOUNTS;

/** More seed accounts (same password): a second supervisor and named students. */
export const PEOPLE = {
  SECOND_SUPERVISOR: "supervisor2@tntech.edu", // Marcus Reyes, Mathematics
  SOPHIE: "sophia.wells@tntech.edu", // Sophia (Sophie) Wells, CSC, charged to grant G21047
  LIZ: "elizabeth.park@tntech.edu", // Elizabeth (Liz) Park, supervised by both supervisors
  KATHERINE: "katherine.diaz@tntech.edu", // has a rejected shift to fix
} as const;

const WCAG_22_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** Exercise account-based themes without changing a shared demo account's saved preference. */
export async function mockAccountTheme(page: Page, theme: "light" | "dark") {
  await page.route(/\/api\/auth\/(login|me)$/, async (route) => {
    const response = await route.fetch();
    if (!response.ok()) {
      await route.fulfill({ response });
      return;
    }
    const body = await response.json();
    if (body.user) body.user.theme = theme;
    else body.theme = theme;
    await route.fulfill({ response, json: body });
  });
}

/** Fails the test on any WCAG 2.2 A/AA violation axe can detect on the current page. */
export async function expectAccessible(page: Page) {
  // Let data finish loading first: a scan that overlaps a load can catch a
  // button mid-way from disabled to enabled and report false contrast failures.
  await page.waitForLoadState("networkidle");
  // Then let CSS transitions settle (e.g. a button fading back from disabled),
  // so axe measures final colors rather than a frame in between.
  // Looping animations never finish, so skip them and cap the wait.
  await page.evaluate(() => Promise.race([
    Promise.all(document.getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
      .map((animation) => animation.finished.catch(() => undefined))),
    new Promise((resolve) => setTimeout(resolve, 2000)),
  ]));
  const results = await new AxeBuilder({ page }).withTags(WCAG_22_AA).analyze();
  const summary = results.violations.map((v) => ({
    rule: v.id,
    help: v.help,
    nodes: v.nodes.map(node => ({ target: node.target, detail: node.failureSummary })),
  }));
  expect(summary, "WCAG 2.2 AA violations").toEqual([]);
}

export async function signIn(page: Page, email: string, password = SEED_PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

/** Signs in and waits for the dashboard. */
export async function signInToDashboard(page: Page, email: string) {
  await signIn(page, email);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Good");
}

/** Signs out (by dropping the session cookie) and signs in as someone else. */
export async function switchUser(page: Page, email: string) {
  await page.context().clearCookies();
  await signInToDashboard(page, email);
}

/** Opens a secondary student category without changing its initial collapsed state. */
export async function openStudentCategory(page: Page, title: string) {
  const category = page.locator("details.student-category").filter({ has: page.locator(".student-category__label strong", { hasText: new RegExp(`^${title}$`) }) });
  if (await category.getAttribute("open") === null) await category.locator(":scope > summary").click();
  await expect(category).toHaveAttribute("open", "");
}

/** Opens an admin tool from the overview tiles. */
export async function openAdminTool(page: Page, title: string) {
  await page.getByRole("button", { name: new RegExp(`^${title}`) }).click();
  await expect(page.getByRole("heading", { level: 2, name: title, exact: true }).first()).toBeVisible();
}

/** Select the previous generated period from server/seed/generate-seed.mjs. */
export async function selectSeededPayrollReport(page: Page, cycle: "BIWEEKLY" | "MONTHLY") {
  const id = cycle === "BIWEEKLY" ? "3" : "4";
  const report = page.locator(".payroll-report");
  const picker = report.getByLabel("Pay period");
  await expect(picker.locator(`option[value="${id}"]`)).toBeAttached();
  if (await picker.inputValue() !== id) {
    const loaded = page.waitForResponse(response => {
      const url = new URL(response.url());
      return url.pathname === "/api/reports/payroll" && url.searchParams.get("payPeriodId") === id;
    });
    await picker.selectOption(id);
    expect((await loaded).ok()).toBe(true);
  }
  await expect(report.locator(".talon-report-status")).toContainText("report lines loaded");
}

/** Opens a focused supervisor category, returning to the overview if needed. */
export async function openSupervisorTool(page: Page, title: string) {
  const category = page.locator(".supervisor-tool").filter({ has: page.locator(".supervisor-tool__title", { hasText: title }) });
  if (await category.getAttribute("open") === null) {
    const back = page.getByRole("button", { name: "Back to Overview", exact: true });
    if (await back.isVisible()) await back.click();
    await category.locator("summary").click();
  }
  await expect(category).toHaveAttribute("open", "");
}

/** The suggestions under a person search. */
export function suggestions(page: Page, label: string) {
  return page.getByRole("listbox", { name: `${label} suggestions` }).getByRole("option");
}

/** Types into a person search and picks the suggestion starting with `name`. */
export async function pickPerson(page: Page, label: string, query: string, name: string, scope: Page | Locator = page) {
  await scope.getByRole("combobox", { name: label }).fill(query);
  await suggestions(page, label).filter({ hasText: name }).first().click();
}

/** The newest emailed link for `to` that contains `path`, read from the test server log. */
export async function latestEmailLink(to: string, path: string): Promise<string> {
  const log = join(__dirname, ".server.log");
  let link: string | undefined;
  await expect
    .poll(() => {
      const blocks = readFileSync(log, "utf8")
        .split("[email] To: ")
        .filter((b) => b.startsWith(to) && b.includes(path));
      link = blocks.at(-1)?.match(new RegExp(`https?://\\S+${path}\\S*`))?.[0];
      return link;
    }, { message: `email to ${to} containing ${path}` })
    .toBeTruthy();
  return link!;
}
