import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { ACCOUNTS, PEOPLE, SEED_PASSWORD, expectAccessible, latestEmailLink, openAdminTool, openStudentCategory, openSupervisorTool, pickPerson, signInToDashboard, switchUser } from "./helpers";

test("admin's own pay stubs are a plain list with a PDF download", async ({ page }) => {
  await signInToDashboard(page, ACCOUNTS.ADMIN);
  await openAdminTool(page, "My Pay Stubs");
  const mine = page.locator(".pay-stubs");
  await expect(mine.getByRole("row")).not.toHaveCount(1);
  await expect(mine.getByRole("cell", { name: "Salary", exact: true }).first()).toBeVisible();
  await expect(mine.getByRole("button", { name: /Approve|Reject/ })).toHaveCount(0);
  const [download] = await Promise.all([page.waitForEvent("download"), mine.getByRole("button", { name: /Download PDF/ }).first().click()]);
  expect(download.suggestedFilename()).toMatch(/^paystub-.*\.pdf$/);
  expect(readFileSync(await download.path()).subarray(0, 5).toString()).toBe("%PDF-");
  await expectAccessible(page);

  // The review list is for students only: the admin's own stub is never in it.
  await page.getByRole("button", { name: "Back to Overview" }).click();
  await openAdminTool(page, "Time Entry Approvals");
  await page.getByLabel("Show reviewed stubs").check();
  const review = page.getByRole("region", { name: "Student pay stub review" });
  await expect(review.getByRole("rowheader", { name: /Sophia \(Sophie\) Wells/ }).first()).toBeVisible();
  await expect(review.getByRole("rowheader", { name: /Renee Admin/ })).toHaveCount(0);
  await expect(review.getByRole("rowheader", { name: /Sabrina Supervisor/ })).toHaveCount(0);
  await expectAccessible(page);
});

test("supervisor stubs show hourly pay calculated from approved time", async ({ page, request }, testInfo) => {
  test.setTimeout(90_000);
  async function headers(email: string) {
    const login = await request.post("/api/auth/login", { data: { email, password: SEED_PASSWORD } });
    expect(login.ok()).toBe(true);
    return { Authorization: `Bearer ${(await login.json()).accessToken}` };
  }
  const admin = await headers(ACCOUNTS.ADMIN);
  const supervisor = await headers(ACCOUNTS.SUPERVISOR);
  const me = await request.get("/api/auth/me", { headers: supervisor });
  expect(me.ok()).toBe(true);
  const { id } = await me.json();
  expect((await request.patch(`/api/users/${id}`, { headers: supervisor, data: { hourlyRate: 22.5 } })).status()).toBe(403);
  expect((await request.post("/api/users", { headers: admin, data: {
    email: "salary-supervisor@tntech.edu", firstName: "Salary", lastName: "Test", role: "SUPERVISOR", payType: "MONTHLY", annualSalary: 58_000,
  } })).status()).toBe(400);

  try {
    await signInToDashboard(page, ACCOUNTS.ADMIN);
    await openAdminTool(page, "User Management");
    await page.getByRole("button", { name: "Edit Sabrina Supervisor", exact: true }).click();
    const edit = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "Sabrina Supervisor", exact: true }) });
    const hourlyRate = edit.getByLabel("Hourly rate ($)");
    await expect(hourlyRate).toHaveValue("18.00");
    await expectAccessible(page);
    await hourlyRate.fill("22.50");
    await edit.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Saved changes for Sabrina Supervisor.")).toBeVisible();

    const month = testInfo.project.name === "desktop" ? "01" : "03";
    const newPeriod = await request.post("/api/payroll/periods", { headers: admin, data: {
      type: "MONTHLY", startDate: `2040-${month}-01T00:00:00Z`, endDate: `2040-${month}-31T23:59:59Z`, payDate: `2040-${month}-31T00:00:00Z`,
    } });
    expect(newPeriod.ok()).toBe(true);
    const periodId = (await newPeriod.json()).id;
    const clockIn = await request.post("/api/timeclock/clock-in", { headers: supervisor, data: {} });
    expect(clockIn.ok()).toBe(true);
    const entryId = (await clockIn.json()).id;
    expect((await request.post("/api/timeclock/clock-out", { headers: supervisor })).ok()).toBe(true);
    expect((await request.patch(`/api/timeclock/${entryId}/correct`, { headers: admin, data: {
      clockIn: `2040-${month}-02T15:00:00Z`, clockOut: `2040-${month}-02T18:00:00Z`,
    } })).ok()).toBe(true);
    expect((await request.patch(`/api/timeclock/${entryId}/decision`, { headers: admin, data: { status: "APPROVED" } })).ok()).toBe(true);
    expect((await request.post(`/api/payroll/periods/${periodId}/generate`, { headers: admin })).ok()).toBe(true);

    await switchUser(page, ACCOUNTS.SUPERVISOR);
    await openSupervisorTool(page, "My Pay Stubs");
    const mine = page.getByRole("region", { name: "Pay stub history" });
    const newStub = mine.getByRole("row").filter({ hasText: "Hourly · $22.50/hr" }).first();
    await expect(newStub.getByRole("cell", { name: "3.00", exact: true })).toBeVisible();
    await expect(newStub.getByRole("cell", { name: "$67.50", exact: true })).toBeVisible();
    await expect(mine.getByRole("cell", { name: "Salary", exact: true })).toHaveCount(0);
    await expectAccessible(page);

    await switchUser(page, PEOPLE.SECOND_SUPERVISOR);
    await openSupervisorTool(page, "My Pay Stubs");
    const seededStub = mine.getByRole("row").filter({ hasText: "$960.00" });
    await expect(seededStub).toContainText("Hourly · $20.00/hr");
    await expectAccessible(page);
  } finally {
    expect((await request.patch(`/api/users/${id}`, { headers: admin, data: { hourlyRate: 18 } })).ok()).toBe(true);
  }
});

test("a student downloads their pay stub as a PDF", async ({ page }) => {
  await signInToDashboard(page, PEOPLE.SOPHIE);
  await openStudentCategory(page, "Pay Stubs");
  const mine = page.locator(".pay-stubs");
  await expect(mine.getByText("$592.25", { exact: true })).toBeVisible();
  await expect(mine.getByText("$11.50", { exact: true }).first()).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), mine.getByRole("button", { name: /Download PDF/ }).first().click()]);
  expect(readFileSync(await download.path()).subarray(0, 5).toString()).toBe("%PDF-");
  await expectAccessible(page);
});

test("admin approves student pay stubs directly from their rows", async ({ page }) => {
  await signInToDashboard(page, ACCOUNTS.ADMIN);
  await openAdminTool(page, "Time Entry Approvals");
  const section = page.locator(".team-pay-stubs");
  const pending = section.getByRole("button", { name: /^Approve pay stub for/ });
  await expect(pending.first()).toBeVisible();
  const before = await pending.count();
  expect(before).toBeGreaterThanOrEqual(2);
  for (const remaining of [before - 1, before - 2]) {
    await pending.first().click();
    await expect(section.locator(":scope > .status-message")).toHaveText(/^Approved the pay stub for/);
    await expect(pending).toHaveCount(remaining);
  }
  await expectAccessible(page);
});

test("a supervisor can still answer an existing pay stub question", async ({ page, request }, testInfo) => {
  const question = `Was a tutoring shift missed? (${testInfo.project.name})`;
  const login = await request.post("/api/auth/login", { data: { email: ACCOUNTS.ADMIN, password: SEED_PASSWORD } });
  expect(login.ok()).toBe(true);
  const { accessToken } = await login.json();
  const headers = { Authorization: `Bearer ${accessToken}` };
  const response = await request.get("/api/payroll/team-stubs", { headers });
  expect(response.ok()).toBe(true);
  const stubs = await response.json() as { id: number; employeeName: string }[];
  const robert = stubs.find((stub) => stub.employeeName === "Robert Hale");
  expect(robert).toBeDefined();
  expect((await request.post(`/api/payroll/stubs/${robert!.id}/flag`, { headers, data: { note: question } })).ok()).toBe(true);

  await signInToDashboard(page, PEOPLE.SECOND_SUPERVISOR);
  const todos = page.getByRole("region", { name: "To-Dos" });
  await expect(todos.getByRole("button", { name: /Answer pay stub questions/ })).toBeVisible();
  await todos.getByRole("button", { name: /Answer pay stub questions/ }).click();
  await expect(page.locator("#team-paystubs-heading")).toBeFocused();
  const section = page.locator(".team-pay-stubs");
  await expect(section.getByRole("rowheader", { name: /Robert Hale/ })).toContainText(question);
  await section.getByLabel("Show reviewed stubs").check();
  await section.getByRole("button", { name: "Answer question on Robert Hale's pay stub" }).click();
  await section.getByLabel("Answer", { exact: true }).fill("Checked the timecard; nothing was missed.");
  await section.getByRole("button", { name: "Mark answered" }).click();
  await expect(section.locator(":scope > .status-message")).toHaveText("Marked the question on Robert Hale's pay stub as answered.");
  await expect(section.getByRole("rowheader", { name: /Robert Hale/ })).toContainText("Answered");
  await expectAccessible(page);
});

test("admin changes a student's hourly rate from the approvals area", async ({ page }) => {
  await signInToDashboard(page, ACCOUNTS.ADMIN);
  await openAdminTool(page, "Time Entry Approvals");
  await pickPerson(page, "Find students", "katherine", "Katherine Diaz", page.locator(".pay-rate-manager"));
  const rate = page.getByRole("spinbutton", { name: /^Katherine Diaz/ });
  const row = page.locator(".pay-rate-row").filter({ has: rate });
  await rate.fill("11.25");
  await row.getByRole("button", { name: "Save rate" }).click();
  await expect(page.locator(".pay-rate-manager > .status-message")).toContainText("Katherine Diaz's hourly rate is now $11.25.");
  await expectAccessible(page);
  // Put it back so other tests see the seeded rate.
  await rate.fill("11.00");
  await row.getByRole("button", { name: "Save rate" }).click();
  await expect(page.locator(".pay-rate-manager > .status-message")).toContainText("is now $11.00.");

  // Rates are no longer edited in User Management.
  await page.getByRole("button", { name: "Back to Overview" }).click();
  await openAdminTool(page, "User Management");
  await expect(page.getByRole("spinbutton", { name: /^Katherine Diaz/ })).toHaveCount(0);
});

test("admin emails each supervisor one checklist of students waiting on them", async ({ page }) => {
  await signInToDashboard(page, ACCOUNTS.ADMIN);
  await openAdminTool(page, "Time Entry Approvals");
  await page.getByRole("button", { name: "Email supervisors now" }).click();
  await expect(page.locator(".reminder-sender").getByRole("status")).toHaveText(/Sent \d+ summary emails?, one per supervisor/);
  // One email per supervisor, listing every waiting student as a checklist line.
  const link = await latestEmailLink(PEOPLE.SECOND_SUPERVISOR, "/");
  expect(link).toContain("http");
  const log = readFileSync(`${__dirname}/.server.log`, "utf8");
  const email = log.split("[email] To: ").filter((block) => block.startsWith(PEOPLE.SECOND_SUPERVISOR) && block.includes("waiting on your approval")).at(-1) ?? "";
  expect(email).toMatch(/\[ \] .+ - \d+ (shifts?|corrections?)/);
  // The demo "supervisor" login has no mailbox, so its summary is skipped, never sent.
  expect(log.split("[email] To: ").some((block) => block.startsWith(`${ACCOUNTS.SUPERVISOR}\n`))).toBe(false);
  expect(log).toContain("the recipient is a demo account");
  await expectAccessible(page);
});
