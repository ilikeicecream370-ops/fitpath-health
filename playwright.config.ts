import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
const port = process.env.TEST_PORT;
if (
  !port ||
  !/^\d+$/.test(port) ||
  new URL(process.env.DATABASE_URL ?? "http://invalid").pathname !==
    "/fitpath_test"
)
  throw Error("Start with npm run test:e2e to isolate the test database");
const baseURL = "http://127.0.0.1:" + port;
export default defineConfig({
  testDir: "./tests/browser",
  fullyParallel: true,
  workers: 2,
  timeout: 30000,
  use: {
    actionTimeout: 8000,
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    channel:
      process.platform === "win32" &&
      existsSync("C:/Program Files/Google/Chrome/Application/chrome.exe")
        ? "chrome"
        : undefined,
  },
  webServer: {
    command:
      "node node_modules/next/dist/bin/next start -H 127.0.0.1 -p " + port,
    url: baseURL,
    timeout: 90000,
    reuseExistingServer: false,
  },
});
