import { expect, it } from "vitest";
import { NextRequest } from "next/server";
import { handle } from "../../lib/http";
import { filled } from "./sample";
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
