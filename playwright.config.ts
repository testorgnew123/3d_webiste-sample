import { loadEnvFile } from "node:process";

import { defineConfig, devices } from "@playwright/test";

try {
  loadEnvFile(".env.local");
} catch {
  // CI provides env vars directly
}

const webgl = { launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] } };

export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3001", trace: "retain-on-failure", screenshot: "only-on-failure" },
  webServer: { command: "npm run dev", url: "http://localhost:3001", reuseExistingServer: true, timeout: 180_000 },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 }, ...webgl } },
    { name: "mobile", use: { ...devices["Pixel 7"], ...webgl }, testMatch: /showroom\.spec/ },
  ],
});
