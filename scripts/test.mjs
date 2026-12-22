import { database, freePort, run } from "./runtime.mjs";
const mode = process.argv[2] ?? "all";
const compatibility = mode === "compat";
const engine = process.argv[3];
if (
  compatibility &&
  (process.argv.length > 4 ||
    (engine !== undefined &&
      !["chromium", "firefox", "webkit"].includes(engine)))
)
  throw Error("Usage: npm run test:compat -- [chromium|firefox|webkit]");
process.env.FITPATH_COMPAT = compatibility ? "1" : "0";
if (mode === "all") await run("vitest/vitest.mjs", "run", "tests/unit");
const pg = await database(true);
try {
  if (mode !== "browser" && !compatibility)
    await run(
      "vitest/vitest.mjs",
      "run",
      "tests/integration",
      ...process.argv.slice(3),
    );
  if (mode !== "integration") {
    process.env.TEST_PORT = String(await freePort());
    await run("next/dist/bin/next", "build", "--webpack");
    await run(
      "@playwright/test/cli.js",
      "test",
      ...(compatibility && engine ? ["--project=" + engine] : []),
    );
  }
} finally {
  await pg.stop();
}
