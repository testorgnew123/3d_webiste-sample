import { rmSync } from "node:fs";
import { join } from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { db, env, loginReady } from "./helpers";

const PLOT = "150";

async function signIn(page: Page) {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/admin\/login/);
  await page.getByLabel("Email").fill(env("LOCAL_ADMIN_EMAIL"));
  await page.getByLabel("Password").fill(env("LOCAL_ADMIN_PASSWORD"));
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: /Hello/ })).toBeVisible();
}

async function statusOf(page: Page, no: string) {
  const res = await page.request.get("/api/status");
  const snap = (await res.json()) as { plots: [string, string][] };
  return snap.plots.find(([n]) => n === no)?.[1];
}

test.describe("admin", () => {
  test("rejects visitors who are not signed in", async ({ page }) => {
    const res = await page.request.get("/admin/leads/export");
    expect(res.status()).toBe(401);
    await page.goto("/admin/plots");
    await expect(page).toHaveURL(/\/admin\/login/);
  });

  test("nobody can sign up through the site", async ({ request }) => {
    const res = await request.post("/api/auth/sign-up/email", { data: { email: "bot@example.com", password: "a-long-password-123", name: "bot" } });
    expect(res.status()).toBe(403);
  });

  test.describe("signed in", () => {
    test.skip(!loginReady, "needs a Neon Auth dev branch: set NEON_AUTH_BASE_URL and run npm run staff:create");

    let original: string;
    test.beforeAll(async () => {
      [{ status: original }] = await db()<{ status: string }[]>`select status from plots where plot_no = ${PLOT}`;
      await db()`update plots set status = 'available' where plot_no = ${PLOT}`;
    });
    test.afterAll(async () => {
      await db()`update plots set status = ${original} where plot_no = ${PLOT}`;
    });

    test("marking a plot sold reaches visitors, and a stale edit is refused", async ({ browser }) => {
      const a = await browser.newContext();
      const pageA = await a.newPage();
      await signIn(pageA);
      const pageB = await a.newPage(); // same staff, second tab with the old version loaded
      for (const p of [pageA, pageB]) {
        await p.goto("/admin/plots");
        await p.getByRole("textbox", { name: "Search plot number" }).fill(PLOT);
      }

      await pageA.getByRole("combobox", { name: `Status of plot ${PLOT}` }).selectOption("sold");
      await expect(pageA.getByText(`Plot ${PLOT}: status saved`)).toBeVisible();

      await expect.poll(() => statusOf(pageA, PLOT), { timeout: 60_000, intervals: [1000, 2000, 5000] }).toBe("s");

      await pageB.getByRole("combobox", { name: `Status of plot ${PLOT}` }).selectOption("reserved");
      await expect(pageB.getByText(/changed by someone else/)).toBeVisible();

      const [last] = await db()`select new_status, changed_by from plot_status_history where plot_no = ${PLOT} order by changed_at desc, id desc limit 1`;
      expect(last).toMatchObject({ new_status: "sold", changed_by: expect.any(String) });
      await a.close();
    });

    test("staff can upload a gallery photo that visitors can load", async ({ page }) => {
      await signIn(page);
      await page.goto("/admin/content");
      await page.getByRole("button", { name: /Gallery & brochure/ }).click();
      // 1x1 PNG
      const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
      await page.locator('input[type="file"]').setInputFiles({ name: "e2e-pixel.png", mimeType: "image/png", buffer: png });
      let row: { id: string; storage_path: string } | undefined;
      await expect
        .poll(
          async () => {
            [row] = await db()<{ id: string; storage_path: string }[]>`select id, storage_path from media where title = 'e2e-pixel'`;
            return row ?? null;
          },
          { timeout: 30_000 },
        )
        .not.toBeNull();
      const pub = await page.request.get(`/media/${row!.storage_path}`);
      expect(pub.status()).toBe(200);
      expect(pub.headers()["content-type"]).toContain("image/png");

      // cleanup: the row, and the file in the local media folder the dev server uses
      await db()`delete from media where id = ${row!.id}`;
      const file = join(".media", ...row!.storage_path.split("/"));
      rmSync(file, { force: true });
      rmSync(`${file}.type`, { force: true });
    });
  });
});

test.describe("database access", () => {
  test("the status feed carries status codes only", async ({ request }) => {
    const res = await request.get("/api/status");
    const text = await res.text();
    expect(res.headers()["cache-control"]).toContain("s-maxage=10");
    expect(text).not.toMatch(/price|rate|notes/);
  });
});
