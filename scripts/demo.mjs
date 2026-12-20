import { database, run } from "./runtime.mjs";
const pg = await database(false);
try {
  await run(
    "next/dist/bin/next",
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    process.env.PORT ?? "3127",
  );
} finally {
  await pg.stop();
}
