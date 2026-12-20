import { database, freePort, run } from "./runtime.mjs";
const mode = process.argv[2] ?? "all";
if (mode === "all") await run("vitest/vitest.mjs", "run", "tests/unit");
const pg = await database(true);
try {
  if (mode !== "browser")
    await run(
      "vitest/vitest.mjs",
      "run",
      "tests/integration",
      ...process.argv.slice(3),
    );
  if (mode !== "integration") {
    process.env.TEST_PORT = String(await freePort());
    await run("next/dist/bin/next", "build", "--webpack");
    await run("@playwright/test/cli.js", "test");
  }
} finally {
  await pg.stop();
}
