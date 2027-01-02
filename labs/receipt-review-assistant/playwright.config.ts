import { defineConfig, devices } from "@playwright/test";
import { fileURLToPath } from "node:url";

const vitePort = process.env.LAB_VITE_PORT ?? "5180";
const baseURL = process.env.LAB_E2E_BASE_URL ?? `http://127.0.0.1:${vitePort}`;
const parsedBaseURL = new URL(baseURL);
if (
  parsedBaseURL.protocol !== "http:" ||
  !["127.0.0.1", "localhost"].includes(parsedBaseURL.hostname) ||
  parsedBaseURL.port !== vitePort ||
  parsedBaseURL.pathname !== "/" ||
  parsedBaseURL.username !== "" ||
  parsedBaseURL.password !== ""
) {
  throw new Error("Lab Playwright must use the Lab Vite loopback origin and port.");
}

/** Lab E2E is intentionally separate from the authenticated root Playwright suite. */
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: 0,
  workers: 1,
  reporter: [["list"]],
  outputDir: "./test-results",
  use: {
    baseURL,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
    video: "retain-on-failure",
  },
  projects: [
    {
      name: "lab-mobile-chromium",
      use: {
        ...devices["iPhone 13"],
        browserName: "chromium",
      },
    },
  ],
  webServer: {
    command: "node ../../scripts/start-receipt-review-lab.mjs",
    cwd: fileURLToPath(new URL(".", import.meta.url)),
    url: baseURL,
    reuseExistingServer: false,
    timeout: 120_000,
    gracefulShutdown: { signal: "SIGINT", timeout: 5_000 },
    env: {
      LAB_CONVEX_API_PORT: process.env.LAB_CONVEX_API_PORT ?? "3220",
      LAB_CONVEX_SITE_PORT: process.env.LAB_CONVEX_SITE_PORT ?? "3221",
      LAB_VITE_PORT: vitePort,
    },
  },
});
