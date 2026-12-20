import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  mkdtempSync,
} from "node:fs";
import { resolve } from "node:path";
import { createServer } from "node:net";
import EmbeddedPostgres from "embedded-postgres";

export function run(entry, ...args) {
  return new Promise((ok, fail) => {
    const child = spawn(process.execPath, ["node_modules/" + entry, ...args], {
      stdio: "inherit",
    });
    child.on("error", fail);
    child.on("exit", (code) =>
      code === 0 ? ok() : fail(new Error(entry + " exited " + code)),
    );
  });
}
export async function freePort() {
  const server = createServer();
  await new Promise((ok, fail) =>
    server.on("error", fail).listen(0, "127.0.0.1", ok),
  );
  const { port } = server.address();
  await new Promise((ok) => server.close(ok));
  return port;
}
export async function database(test) {
  mkdirSync(".runtime", { recursive: true });
  const databaseDir = test
    ? mkdtempSync(resolve(".runtime/test-"))
    : resolve(".runtime/demo");
  const secret = ".runtime/demo.pass";
  const password =
    !test && existsSync(secret)
      ? readFileSync(secret, "utf8")
      : randomBytes(24).toString("hex");
  if (!test && !existsSync(secret))
    writeFileSync(secret, password, { mode: 0o600, flag: "wx" });
  const port = await freePort();
  const pg = new EmbeddedPostgres({
    databaseDir,
    port,
    user: "postgres",
    password,
    persistent: !test,
    authMethod: "scram-sha-256",
    initdbFlags: ["--locale=C", "--encoding=UTF8"],
    postgresFlags: ["-h", "127.0.0.1"],
    onLog: () => {},
  });
  const fresh = !existsSync(databaseDir + "/PG_VERSION");
  if (fresh) await pg.initialise();
  await pg.start();
  try {
    const name = test ? "fitpath_test" : "fitpath_demo";
    if (fresh) await pg.createDatabase(name);
    process.env.DATABASE_URL =
      "postgresql://postgres:" + password + "@127.0.0.1:" + port + "/" + name;
    process.env.DEMO_PAY = "true";
    process.env.COOKIE_SECURE = "false";
    process.env.NEXT_TELEMETRY_DISABLED = "1";
    await run("prisma/build/index.js", "migrate", "deploy");
    return pg;
  } catch (error) {
    await pg.stop();
    throw error;
  }
}
