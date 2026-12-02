import { expect, type Page } from "@playwright/test";
import postgres from "postgres";

export const env = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} missing: run against a local stack with .env.local`);
  return v;
};

let client: ReturnType<typeof postgres> | null = null;

/** Direct database access for test setup and assertions (the local database). */
export function db() {
  client ??= postgres(env("DATABASE_URL"), { max: 1, prepare: false, idle_timeout: 5, onnotice: () => {} });
  return client;
}

/** Admin tests that sign in need a Neon Auth dev branch and a staff login. */
export const loginReady = Boolean(process.env.NEON_AUTH_BASE_URL && process.env.LOCAL_ADMIN_EMAIL && process.env.LOCAL_ADMIN_PASSWORD);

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
