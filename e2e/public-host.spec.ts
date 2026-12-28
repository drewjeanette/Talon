import { test, expect } from "@playwright/test";
import { clientIp, redirectToPublicHost } from "../server/src/lib/public-host";

const APP_URL = "https://talontime.andrewjeanette.com";
const WORKER_IP = "2a06:98c0:3600::103";

const redirect = (url: string, headers: Record<string, string> = {}, appUrl: string | undefined = APP_URL) =>
  redirectToPublicHost(new Request(url, { headers }), appUrl);

test("pages on talontime.org forward to the same page at the public address", () => {
  const response = redirect("https://talontime.org/reset-password?token=abc");
  expect(response?.status).toBe(302);
  expect(response?.headers.get("Location")).toBe(`${APP_URL}/reset-password?token=abc`);
  // A path that looks like another host must stay on ours.
  expect(redirect("https://talontime.org//evil.example/x")?.headers.get("Location")).toBe(`${APP_URL}//evil.example/x`);
});

test("API calls, proxied requests and local development are not forwarded", () => {
  expect(redirect("https://talontime.org/api/health")).toBeNull();
  expect(redirect("https://talontime.org/", { "X-Talon-Proxy": "andrewjeanette.com" })).toBeNull();
  expect(redirect("http://localhost:8787/")).toBeNull();
  expect(redirect("https://talontime.org/", {}, "http://localhost:8787")).toBeNull();
  expect(redirect("https://talontime.org/", {}, "https://talontime.org")).toBeNull();
});

test("the forwarded client IP is trusted only from the proxy's zone", () => {
  const ip = (headers: Record<string, string>) => clientIp(new Headers(headers));
  const forwarded = { "X-Talon-Client-IP": "203.0.113.7" };

  expect(ip({ ...forwarded, "CF-Connecting-IP": WORKER_IP, "CF-Worker": "andrewjeanette.com" })).toBe("203.0.113.7");
  expect(ip({ ...forwarded, "CF-Connecting-IP": "198.51.100.2" })).toBe("198.51.100.2");
  expect(ip({ ...forwarded, "CF-Connecting-IP": "198.51.100.2", "CF-Worker": "andrewjeanette.com" })).toBe("198.51.100.2");
  expect(ip({ ...forwarded, "CF-Connecting-IP": WORKER_IP, "CF-Worker": "example.com" })).toBe(WORKER_IP);
  expect(ip({})).toBeNull();
});

test("the server still serves pages and unknown API routes", async ({ request }) => {
  const page = await request.get("/login");
  expect(page.status()).toBe(200);
  expect(page.headers()["content-type"]).toContain("text/html");
  const missing = await request.get("/api/nope");
  expect(missing.status()).toBe(404);
  expect(await missing.json()).toEqual({ error: "Not found." });
});
