import { db } from "./helper";
import { pay } from "../../lib/access";
import { createDraft, save, submit } from "../../lib/assessments";
import * as health from "../../lib/health";
import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { handle } from "../../lib/http";
import { body, filled } from "./sample";
const call = (
  path: string,
  token?: string,
  data?: string,
  method = "POST",
  headers = {},
) =>
  handle(
    new NextRequest("http://localhost" + path, {
      method,
      headers: {
        host: "localhost",
        "Content-Type": "application/json",
        Cookie: "fitpath=" + token,
        ...headers,
      },
      body: data,
    }),
  );
it("sets an opaque cookie and no other identifiers", async () => {
  const r = await call("/sessions");
  expect(r.headers.get("set-cookie")).toContain("HttpOnly");
  expect(await r.json()).toEqual({ ready: true });
});
it("requires a session", async () =>
  expect((await call("/assessments")).status).toBe(401));
it("accepts a zero-byte streamed POST from the production server", async () => {
  expect((await call("/sessions", undefined, "")).status).toBe(201);
});
it("rejects malformed JSON", async () =>
  expect((await call("/sessions", undefined, "{")).status).toBe(400));
it("rejects excessive bodies", async () =>
  expect((await call("/sessions", undefined, " ".repeat(8193))).status).toBe(
    413,
  ));
it("rejects cross-origin mutation", async () =>
  expect(
    (
      await call("/sessions", undefined, "{}", "POST", {
        origin: "https://example.com",
      })
    ).status,
  ).toBe(403));
it("returns trace and field on error without echoing submitted data", async () => {
  const a = await filled(1);
  const r = await call(
    "/assessments/" + a.id + "/steps/2",
    a.token,
    JSON.stringify({
      version: 1,
      requestId: crypto.randomUUID(),
      answers: { age: "42;invalid", sex: "female" },
    }),
    "PUT",
  );
  expect(r.status).toBe(422);
  expect(await r.json()).toMatchObject({
    field: "age",
    traceId: r.headers.get("x-request-id"),
  });
});
it("does not leak paid fields through submit, current or report", async () => {
  const a = await filled();
  for (const r of [
    await call("/assessments/" + a.id + "/submit", a.token, '{"version":5}'),
    await call("/assessments/current", a.token, undefined, "GET"),
    await call("/assessments/" + a.id + "/report", a.token, undefined, "GET"),
  ]) {
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toContain("no-store");
    expect(await r.text()).not.toMatch(/calories|curve|targetDate|1970|67\.75/);
  }
});

async function submittedMember() {
  const a = await filled();
  const { reportId } = await submit(a.uid, a.id, { version: 5 });
  await pay(a.uid, { eventId: crypto.randomUUID(), assessmentId: a.id });
  return { ...a, reportId };
}
it("guards simulation by session, ownership, submission and active membership", async () => {
  const a = await filled();
  const path = "/assessments/" + a.id + "/simulate";
  const data = '{"days":0}';
  expect((await call(path, undefined, data)).status).toBe(401);
  expect((await call(path, a.token, data)).status).toBe(409);
  await submit(a.uid, a.id, { version: 5 });
  const denied = await call(path, a.token, data);
  expect(denied.status).toBe(403);
  expect(await denied.text()).not.toMatch(/calories|curve|targetDate/);
  const b = await submittedMember();
  expect((await call(path, b.token, data)).status).toBe(404);
});
it("accepts only a single integer frequency and rejects unsupported reports", async () => {
  const a = await submittedMember();
  const path = "/assessments/" + a.id + "/simulate";
  for (const input of [
    null,
    {},
    [],
    { days: -1 },
    { days: 8 },
    { days: 2.5 },
    { days: "3" },
    { days: true },
    { days: null },
    { days: 3, weight: 85 },
    { days: 3, userId: a.uid },
    { days: 4, createdAt: "2020-01-01" },
  ]) {
    expect((await call(path, a.token, JSON.stringify(input))).status).toBe(422);
  }
  await db.report.update({
    where: { id: a.reportId },
    data: { algorithm: "unknown" },
  });
  expect((await call(path, a.token, '{"days":7}')).status).toBe(409);
});
it("simulates with the original calculation time without changing stored data", async () => {
  const a = await submittedMember();
  const where = { id: a.id };
  const stored = () =>
    db.assessment.findUniqueOrThrow({ where, include: { report: true } });
  const before = await stored();
  const calc = vi.spyOn(health, "calculate");
  try {
    for (const [days, calories] of [
      [0, 1576],
      [1, 1773],
      [2, 1773],
      [3, 1970],
      [4, 1970],
      [5, 2167],
      [6, 2167],
      [7, 2167],
    ] as const) {
      const response = await call(
        "/assessments/" + a.id + "/simulate",
        a.token,
        JSON.stringify({ days }),
      );
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(await response.json()).toEqual({ days, calories });
      expect(calc).toHaveBeenLastCalledWith(
        expect.objectContaining({ days, weight: 72, target: 68 }),
        before.report!.createdAt,
      );
    }
  } finally {
    calc.mockRestore();
  }
  expect(await stored()).toEqual(before);
});

it("pages only owned submissions and keeps old reports accessible during a new draft", async () => {
  const a = await filled(),
    b = await filled();
  const get = (suffix = "", token = a.token) =>
    call("/assessments/history" + suffix, token, undefined, "GET");
  await submit(b.uid, b.id, { version: 5 });
  expect(await (await get()).json()).toEqual({ items: [], nextCursor: null });
  expect((await get("?cursor=" + b.id)).status).toBe(404);
  expect((await get("?limit=21")).status).toBe(422);
  await submit(a.uid, a.id, { version: 5 });
  const second = await createDraft(a.uid);
  for (let i = 1; i <= 5; i++) await save(a.uid, second.id, i, body(i));
  await submit(a.uid, second.id, { version: 5 });
  const draft = await createDraft(a.uid);
  const time = new Date("2026-12-01T08:00:00Z");
  await db.report.updateMany({
    where: { assessmentId: { in: [a.id, second.id] } },
    data: { createdAt: time },
  });
  const [first, last] = [a.id, second.id].sort().reverse();
  const item = (id: string) => ({
    id,
    createdAt: time.toISOString(),
    goal: "lose",
    days: 3,
  });
  expect(await (await get("?limit=1")).json()).toEqual({
    items: [item(first!)],
    nextCursor: first,
  });
  expect(await (await get("?cursor=" + first)).json()).toEqual({
    items: [item(last!)],
    nextCursor: null,
  });
  expect((await get("?cursor=" + draft.id)).status).toBe(404);
  const read = () =>
    call("/assessments/" + a.id + "/report", a.token, undefined, "GET");
  expect((await (await read()).json()).access).toBe("free");
  await pay(a.uid, { assessmentId: second.id, eventId: crypto.randomUUID() });
  expect((await (await read()).json()).access).toBe("active");
  await db.session.updateMany({
    where: { userId: a.uid },
    data: { expiresAt: new Date(0) },
  });
  expect((await get()).status).toBe(401);
});

it("authorizes each report used for comparison for free and paid readers", async () => {
  const owner = await filled(),
    other = await filled();
  await submit(owner.uid, owner.id, { version: 5 });
  await submit(other.uid, other.id, { version: 5 });
  const draft = await createDraft(owner.uid);
  const read = (id: string) =>
    call("/assessments/" + id + "/report", owner.token, undefined, "GET");
  for (const access of ["free", "active"]) {
    if (access === "active")
      await pay(owner.uid, {
        assessmentId: owner.id,
        eventId: crypto.randomUUID(),
      });
    const list = await (
      await call("/assessments/history", owner.token, undefined, "GET")
    ).json();
    expect(list.items).toEqual([
      { id: owner.id, days: 3, goal: "lose", createdAt: expect.any(String) },
    ]);
    expect((await read(other.id)).status).toBe(404);
    expect((await read(draft.id)).status).toBe(409);
    const record = await (await read(owner.id)).json();
    expect(record).toMatchObject({
      access,
      weight: 72,
      bmi: 25.5,
      target: 68,
      goal: "lose",
    });
    for (const key of ["calories", "targetDate", "curve"])
      expect(Object.hasOwn(record, key)).toBe(access === "active");
  }
});

it("only accepts fixed UI observations for an owned assessment in the right state", async () => {
  const a = await filled(0),
    b = await filled(0);
  const path = "/assessments/" + a.id + "/funnel";
  const send = (data: unknown, token = a.token) =>
    call(path, token, JSON.stringify(data));
  expect((await call(path)).status).toBe(401);
  expect((await send({ kind: "restored" }, b.token)).status).toBe(404);
  for (const kind of ["restored", "preview", "opened", "closed"])
    expect((await send({ kind })).status).toBe(409);
  for (const data of [
    { kind: "paid" },
    { kind: "started" },
    { kind: "step1" },
    { kind: "submitted" },
    { kind: "custom" },
    { kind: "preview", weight: 72 },
    { kind: "preview", text: "example" },
  ]) {
    expect((await send(data)).status).toBe(422);
  }
  for (let i = 1; i <= 5; i++) await save(a.uid, a.id, i, body(i));
  expect((await send({ kind: "restored" })).status).toBe(200);
  await submit(a.uid, a.id, { version: 5 });
  expect((await send({ kind: "restored" })).status).toBe(409);
  expect((await send({ kind: "preview" })).status).toBe(200);
  await pay(a.uid, { assessmentId: a.id, eventId: crypto.randomUUID() });
  expect((await send({ kind: "preview" })).status).toBe(409);
  expect((await send({ kind: "closed" })).status).toBe(200);
});
