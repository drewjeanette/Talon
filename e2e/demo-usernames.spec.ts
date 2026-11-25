import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { SEED_PASSWORD, expectAccessible } from "./helpers";

for (const [username, role] of [["Admin", "ADMIN"], ["supervisor", "SUPERVISOR"], ["student", "STUDENT"]] as const) {
  test(`demo ${role.toLowerCase()} signs in with the bare username "${username}"`, async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email", { exact: true }).fill(username);
    await page.getByLabel("Password", { exact: true }).fill(SEED_PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("banner").locator(".app-header__role")).toHaveText(role);
    await expectAccessible(page);
  });
}

test("only the three demo usernames skip the @tntech.edu rule", async ({ request }) => {
  for (const email of ["admin2", "root", "someone@gmail.com", "admin@example.com"]) {
    const response = await request.post("/api/auth/login", { data: { email, password: SEED_PASSWORD } });
    expect(response.status(), email).toBe(400);
  }
});

test("demo usernames never receive email, even a password reset", async ({ request }) => {
  const response = await request.post("/api/auth/forgot-password", { data: { email: "student" } });
  expect(response.ok()).toBe(true);
  await expect.poll(() => readFileSync(`${__dirname}/.server.log`, "utf8")).toContain('Skipped "Reset your Talon password": the recipient is a demo account.');
  const sent = readFileSync(`${__dirname}/.server.log`, "utf8").split("[email] To: ").some((block) => block.startsWith("student\n"));
  expect(sent).toBe(false);
});
