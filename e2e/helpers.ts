import { expect, type Page } from "@playwright/test";

export const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} missing: run against a local stack with .env.local`);
  return v;
};

/** Service-role REST call (test setup/assertions only). */
export async function rest(path: string, init: RequestInit = {}) {
  const key = env("SUPABASE_SECRET_KEY");
  const res = await fetch(`${env("NEXT_PUBLIC_SUPABASE_URL")}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json", Prefer: "return=representation", ...(init.headers ?? {}) },
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

export async function waitForScene(page: Page) {
  await expect(page.locator("canvas")).toBeVisible();
  await page.waitForFunction(() => typeof (window as unknown as { __plotScreen?: unknown }).__plotScreen === "function");
  await expect(page.getByRole("status")).toHaveCount(0, { timeout: 30_000 }); // loading screen gone
}

export async function plotScreen(page: Page, no: string) {
  // Camera transitions settle in ~1 s.
  await page.waitForTimeout(1500);
  const pt = await page.evaluate((n) => (window as unknown as { __plotScreen: (n: string) => { x: number; y: number } | null }).__plotScreen(n), no);
  expect(pt, `plot ${no} on screen`).not.toBeNull();
  return pt!;
}
