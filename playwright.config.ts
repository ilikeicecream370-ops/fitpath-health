import { defineConfig } from "@playwright/test";
import { existsSync } from "node:fs";
const port = process.env.TEST_PORT;
const database = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (
  !port ||
  !/^\d+$/.test(port) ||
  database.hostname !== "127.0.0.1" ||
  database.pathname !== "/fitpath_test"
)
  throw Error("Start with npm run test:e2e to isolate the test database");
const baseURL = "http://127.0.0.1:" + port;
const engines = ["chromium", "firefox", "webkit"] as const;
const compatibility = process.env.FITPATH_COMPAT === "1";
export default defineConfig({
  testDir: "./tests/browser",
  projects: compatibility
    ? engines.map((browserName) => ({
        name: browserName,
        testMatch: ["**/flow.spec.ts", "**/maintenance.spec.ts"],
        use: { browserName },
      }))
    : [
        {
          name: "default",
          use: {
            browserName: "chromium",
            channel:
              process.platform === "win32" &&
              existsSync(
                "C:/Program Files/Google/Chrome/Application/chrome.exe",
              )
                ? "chrome"
                : undefined,
          },
        },
      ],
  fullyParallel: true,
  workers: 2,
  timeout: 30000,
  use: {
    actionTimeout: 8000,
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command:
      "node node_modules/next/dist/bin/next start -H 127.0.0.1 -p " + port,
    url: baseURL,
    timeout: 90000,
    reuseExistingServer: false,
  },
});
