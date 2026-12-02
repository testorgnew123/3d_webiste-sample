import { expect, test } from "@playwright/test";

import { plotScreen, rest, waitForScene } from "./helpers";

test.describe("public showroom", () => {
  test("loads the 3D plan with live availability counts", async ({ page }) => {
    await page.goto("/");
    await waitForScene(page);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("radio", { name: "Availability" })).toBeVisible();
  });

  test("deep link /plot/10 frames the plot and opens its panel", async ({ page }) => {
    await page.goto("/plot/10");
    await waitForScene(page);
    const panel = page.getByRole("complementary", { name: "Plot 10 details" });
    await expect(panel.getByRole("heading", { name: "Plot 10" })).toBeVisible();
    await expect(panel.getByTestId("plot-area")).toContainText("sq yd");
    await expect(page).toHaveTitle(/Plot 10/);
  });

  test("tapping a plot selects it, dragging does not", async ({ page, isMobile }) => {
    await page.goto("/");
    await waitForScene(page);
    const target = await plotScreen(page, "35");
    if (isMobile) await page.touchscreen.tap(target.x, target.y);
    else await page.mouse.click(target.x, target.y);
    await expect(page.getByRole("heading", { name: "Plot 35" })).toBeVisible();
    await expect(page).toHaveURL(/\/plot\/35$/);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("heading", { name: "Plot 35" })).toHaveCount(0);

    if (!isMobile) {
      const again = await plotScreen(page, "36");
      await page.mouse.move(again.x, again.y);
      await page.mouse.down();
      await page.mouse.move(again.x + 60, again.y + 30, { steps: 6 });
      await page.mouse.up();
      await page.waitForTimeout(500);
      await expect(page.getByRole("complementary", { name: /Plot .* details/ })).toHaveCount(0);
    }
  });

  test("picks the same plot in 2D", async ({ page, isMobile }) => {
    test.skip(isMobile, "covered on desktop");
    await page.goto("/");
    await waitForScene(page);
    await page.getByRole("radio", { name: "2D" }).click();
    const target = await plotScreen(page, "120");
    await page.mouse.click(target.x, target.y);
    await expect(page.getByRole("heading", { name: "Plot 120" })).toBeVisible();
  });

  test("search finds a plot and the map view opens", async ({ page }) => {
    await page.goto("/");
    await waitForScene(page);
    await page.getByRole("button", { name: "Find plot" }).click();
    await page.getByRole("textbox", { name: "Find a plot by number" }).fill("sco 3");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Plot SCO-3" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("radio", { name: "Map" }).click();
    await expect(page.getByTestId("map-view")).toBeVisible();
  });

  test("without WebGL2 the 2D plan still lets visitors pick plots", async ({ page }) => {
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      // @ts-expect-error test stub: pretend the GPU is unavailable
      HTMLCanvasElement.prototype.getContext = function (type: string, ...rest: unknown[]) {
        return type === "webgl2" ? null : original.call(this, type, ...(rest as []));
      };
    });
    await page.goto("/");
    await expect(page.getByText("3D view isn't available on this device")).toBeVisible();
    await expect(page.locator("canvas")).toHaveCount(0);
    await page.locator('[data-no="12"]').click();
    await expect(page.getByRole("heading", { name: "Plot 12" })).toBeVisible();
  });

  test("a visit request is validated, then stored with consent", async ({ page }) => {
    const name = `E2E Visitor ${Date.now()}`;
    await page.goto("/?ref=broker-e2e&utm_source=e2e");
    await waitForScene(page);
    await page.getByRole("button", { name: "Book a visit" }).click();
    await page.getByRole("button", { name: "Request a site visit" }).click();
    await expect(page.getByText("Enter a 10-digit Indian mobile number")).toBeVisible();
    await page.getByLabel("Full name").fill(name);
    await expect(page.getByLabel("Full name")).toHaveValue(name); // fields survive a failed submit
    await page.getByLabel("Mobile number").fill("98765 43210");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "Request a site visit" }).click();
    await expect(page.getByText(/Thank you/)).toBeVisible();

    const { body } = await rest(`leads?select=phone,ref,utm,consent_version&name=eq.${encodeURIComponent(name)}`);
    expect(body).toEqual([{ phone: "+919876543210", ref: "broker-e2e", utm: { utm_source: "e2e" }, consent_version: expect.any(String) }]);
    await rest(`leads?name=eq.${encodeURIComponent(name)}`, { method: "DELETE" });
  });
});
