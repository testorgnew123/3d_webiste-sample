import { expect, test, type Page } from "@playwright/test";

import { env, rest } from "./helpers";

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
  let original: string;
  test.beforeAll(async () => {
    original = (await rest(`plots?select=status&plot_no=eq.${PLOT}`)).body[0].status;
    await rest(`plots?plot_no=eq.${PLOT}`, { method: "PATCH", body: JSON.stringify({ status: "available" }) });
  });
  test.afterAll(async () => {
    await rest(`plots?plot_no=eq.${PLOT}`, { method: "PATCH", body: JSON.stringify({ status: original }) });
  });

  test("rejects visitors who are not signed in", async ({ page }) => {
    const res = await page.request.get("/admin/leads/export");
    expect(res.status()).toBe(401);
    await page.goto("/admin/plots");
    await expect(page).toHaveURL(/\/admin\/login/);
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

    const history = await rest(`plot_status_history?select=new_status,changed_by&plot_no=eq.${PLOT}&order=changed_at.desc&limit=1`);
    expect(history.body[0]).toMatchObject({ new_status: "sold", changed_by: expect.any(String) });
    await a.close();
  });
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
        row = (await rest("media?select=id,storage_path&title=eq.e2e-pixel")).body?.[0];
        return row ?? null;
      },
      { timeout: 30_000 },
    )
    .not.toBeNull();
  const url = env("NEXT_PUBLIC_SUPABASE_URL");
  const pub = await page.request.get(`${url}/storage/v1/object/public/media/${row!.storage_path}`);
  expect(pub.status()).toBe(200);
  expect(pub.headers()["content-type"]).toContain("image/png");

  // cleanup with the service key so a real gallery item can never be touched
  const key = env("SUPABASE_SECRET_KEY");
  await page.request.delete(`${url}/storage/v1/object/media/${row!.storage_path}`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  await rest(`media?id=eq.${row!.id}`, { method: "DELETE" });
});

test.describe("database access", () => {
  test("the public key can neither read plots nor insert leads", async ({ request }) => {
    const url = env("NEXT_PUBLIC_SUPABASE_URL");
    const key = env("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
    const read = await request.get(`${url}/rest/v1/plots?select=plot_no,notes&limit=1`, { headers: { apikey: key } });
    expect(read.status()).toBe(401);
    const write = await request.post(`${url}/rest/v1/leads`, {
      headers: { apikey: key, "Content-Type": "application/json" },
      data: { kind: "site_visit", name: "bot", phone: "+919876543210", consent_version: "x" },
    });
    expect([401, 403]).toContain(write.status());
  });

  test("the status feed carries status codes only", async ({ request }) => {
    const res = await request.get("/api/status");
    const text = await res.text();
    expect(res.headers()["cache-control"]).toContain("s-maxage=10");
    expect(text).not.toMatch(/price|rate|notes/);
  });
});
