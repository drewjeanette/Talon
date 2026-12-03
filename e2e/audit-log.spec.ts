import { test, expect, type APIRequestContext } from "@playwright/test";
import { ACCOUNTS, SEED_PASSWORD, expectAccessible, mockAccountTheme, pickPerson, signInToDashboard } from "./helpers";

async function headersFor(request: APIRequestContext, username: string) {
  const login = await request.post("/api/auth/login", { data: { email: username, password: SEED_PASSWORD } });
  expect(login.ok()).toBeTruthy();
  return { Authorization: `Bearer ${(await login.json()).accessToken}` };
}

/** Clocks the demo student in (closing any open shift first) and returns the new entry id. */
async function studentClocksIn(request: APIRequestContext) {
  const headers = await headersFor(request, ACCOUNTS.STUDENT);
  const jobs: { id: number }[] = await (await request.get("/api/timeclock/my-jobs", { headers })).json();
  const data = jobs.length > 1 ? { jobId: jobs[0].id } : {};
  let started = await request.post("/api/timeclock/clock-in", { headers, data });
  if (started.status() === 409) {
    expect((await request.post("/api/timeclock/clock-out", { headers })).ok()).toBeTruthy();
    started = await request.post("/api/timeclock/clock-in", { headers, data });
  }
  expect(started.status()).toBe(201);
  return { headers, entryId: (await started.json()).id as number };
}

test("admin sees a student's clock-in in the audit log", async ({ page, request }) => {
  const { headers: student, entryId } = await studentClocksIn(request);
  try {
    await signInToDashboard(page, ACCOUNTS.ADMIN);
    await page.getByRole("banner").getByRole("link", { name: "Settings" }).click();
    await page.getByRole("tab", { name: "Audit Log" }).click();
    await expect(page).toHaveURL(/tab=audit-log/);
    await expect(page.getByRole("heading", { name: "Audit Log", level: 2 })).toBeVisible();
    await expect(page.getByText("Talon never deletes audit events")).toBeVisible();

    const table = page.getByRole("table", { name: "Audit events, newest first" });
    await expect(page.getByRole("status").filter({ hasText: "newest first" })).toBeVisible();
    // The admin's own sign-in is the newest kind of event and shows a readable label.
    await expect(table.getByRole("rowheader", { name: "Signed in" }).first()).toBeVisible();
    await expectAccessible(page);

    // Narrow to the student's clock-ins with the shared person search and filters.
    await pickPerson(page, "Person who acted", "Chris", "Chris Student");
    await page.getByLabel("Action", { exact: true }).selectOption({ label: "Clocked in" });
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago" }).format(new Date());
    await page.getByLabel("From", { exact: true }).fill(today);
    await page.getByLabel("To", { exact: true }).fill(today);
    await page.getByRole("button", { name: "Apply filters" }).click();

    const newest = table.getByRole("row").nth(1);
    await expect(newest.getByRole("rowheader")).toHaveText("Clocked in");
    await expect(newest).toContainText("Chris Student (Student)");
    await expect(newest).toContainText(`Time entry #${entryId}`);
    expect(new Set(await table.getByRole("rowheader").allTextContents())).toEqual(new Set(["Clocked in"]));
    await expectAccessible(page);

    // Read-only: no edit or delete controls in the table, and no write routes.
    await expect(table.getByRole("button")).toHaveCount(0);
    const admin = await headersFor(request, ACCOUNTS.ADMIN);
    expect((await request.delete("/api/audit-logs/1", { headers: admin })).status()).toBe(405);

    // Viewing the log is itself recorded.
    const views = await (await request.get("/api/audit-logs?action=AUDIT_LOG_VIEW", { headers: admin })).json();
    expect(views.events[0]).toMatchObject({ action: "AUDIT_LOG_VIEW", actor: { name: "Renee Admin" } });

    // The query is validated.
    expect((await request.get("/api/audit-logs?from=yesterday", { headers: admin })).status()).toBe(400);
    expect((await request.get("/api/audit-logs?from=2026-02-02&to=2026-02-01", { headers: admin })).status()).toBe(400);
    expect((await request.get("/api/audit-logs?pageSize=1000", { headers: admin })).status()).toBe(400);
  } finally {
    await request.post("/api/timeclock/clock-out", { headers: student });
  }
});

for (const role of ["SUPERVISOR", "STUDENT"] as const) {
  test(`${role.toLowerCase()} cannot see the audit log`, async ({ page, request }) => {
    const headers = await headersFor(request, ACCOUNTS[role]);
    expect((await request.get("/api/audit-logs", { headers })).status()).toBe(403);
    expect((await request.get("/api/audit-logs/filters", { headers })).status()).toBe(403);
    expect((await request.get("/api/audit-logs")).status()).toBe(401);

    await signInToDashboard(page, ACCOUNTS[role]);
    await page.goto("/settings?tab=audit-log");
    await expect(page.getByRole("tab", { name: "Notifications" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Audit Log" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Audit Log" })).toHaveCount(0);
    await expectAccessible(page);
  });
}

test("audit log is accessible in dark mode", async ({ page }, testInfo) => {
  await mockAccountTheme(page, "dark");
  await signInToDashboard(page, ACCOUNTS.ADMIN);
  await page.goto("/settings?tab=audit-log");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("table", { name: "Audit events, newest first" }).getByRole("rowheader").first()).toBeVisible();
  await expectAccessible(page);
  await page.locator(".audit-log").screenshot({ path: testInfo.outputPath("audit-log-dark.png") });
});
