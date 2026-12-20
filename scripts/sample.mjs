import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const root = new URL(process.argv[2] ?? "http://127.0.0.1:3127").origin;
let cookie = "";
async function request(path, method = "GET", body = {}) {
  const res = await fetch(root + path, {
    method,
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
      Origin: root,
    },
    body: method === "GET" ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw Error(path + " returned " + res.status);
  if (path === "/sessions")
    cookie = res.headers.get("set-cookie").split(";")[0];
  return res.json();
}
await request("/sessions", "POST");
const { id } = await request("/assessments", "POST");
const path = "/assessments/" + id;
const steps = [
  { goal: "lose" },
  { sex: "female", age: 30 },
  { height: 168, weight: 72 },
  { target: 68 },
  { days: 3 },
];
for (const [i, answers] of steps.entries()) {
  await request(path + "/steps/" + (i + 1), "PUT", {
    answers,
    version: i,
    requestId: randomUUID(),
  });
  if (i === 2) assert.equal((await request("/assessments/current")).next, 4);
}
const { reportId } = await request(path + "/submit", "POST", { version: 5 });
const before = await request(path + "/report");
assert.equal(before.access, "free");
assert.equal(before.bmi, 25.5);
for (const field of ["calories", "curve", "targetDate"])
  assert(!Object.hasOwn(before, field));
const event = { eventId: randomUUID(), assessmentId: id };
const paid = await request("/pay", "POST", event);
assert.deepEqual(await request("/pay", "POST", event), paid);
const after = await request(path + "/report");
assert.equal(after.access, "active");
assert.equal(after.reportId, reportId);
assert.equal(before.reportId, reportId);
assert.equal(after.calories, 1970);
assert.equal(after.curve.length, 17);
mkdirSync(".runtime", { recursive: true });
const file = ".runtime/paid-" + Date.now() + ".json";
writeFileSync(
  file,
  JSON.stringify(
    {
      origin: root,
      sessionId: cookie.split("=")[1],
      cookie,
      report: root + path + "/report",
      event,
      expiresBy: new Date(Date.now() + 7 * 86400000).toISOString(),
      before,
      after,
    },
    null,
    2,
  ),
  { mode: 0o600, flag: "wx" },
);
console.log(
  "PASS: restore, preview, payment replay, report identity and full curve. Private fixture:",
  file,
);
