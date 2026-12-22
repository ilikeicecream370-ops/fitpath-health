import { observe } from "./funnel";
import { NextRequest } from "next/server";
import { z } from "zod";
import { cookieName, cookie, identify, openSession } from "./session";
import { Problem, missing } from "./errors";
import {
  createDraft,
  current,
  history,
  save,
  simulate,
  submit,
} from "./assessments";
import { pay, report } from "./access";
import { validate } from "./health";

async function body(req: NextRequest) {
  if (
    req.method === "GET" ||
    !req.body ||
    req.headers.get("content-length") === "0"
  )
    return {};
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json")
    throw new Problem(415, "CONTENT_TYPE", "请使用 JSON");
  const reader = req.body.getReader();
  const decoder = new TextDecoder();
  let text = "",
    size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 8192) {
      await reader.cancel();
      throw new Problem(413, "TOO_LARGE", "内容过长");
    }
    text += decoder.decode(value, { stream: true });
  }
  if (!size) return {};
  try {
    return JSON.parse(text + decoder.decode()) as unknown;
  } catch {
    throw new Problem(400, "INVALID_JSON", "请求格式错误");
  }
}
export async function handle(req: NextRequest): Promise<Response> {
  const traceId = crypto.randomUUID();
  const headers = new Headers({
    "Cache-Control": "private, no-store",
    Vary: "Cookie",
    "X-Request-Id": traceId,
  });
  const respond = (value: unknown, status = 200) =>
    Response.json(value, { status, headers });
  try {
    if (req.method !== "GET") {
      const origin = req.headers.get("origin");
      const host = req.headers.get("host");
      if (
        req.headers.get("sec-fetch-site") === "cross-site" ||
        (origin && origin !== "https://" + host && origin !== "http://" + host)
      )
        throw new Problem(403, "ORIGIN", "请求来源不匹配");
    }
    const data = await body(req);
    const token = req.cookies.get(cookieName)?.value;
    const path = req.nextUrl.pathname;
    const key = req.method + " " + path;
    if (key === "POST /sessions") {
      validate(z.strictObject({}), data);
      const secret = await openSession(token);
      if (secret)
        headers.set(
          "Set-Cookie",
          cookie(
            secret,
            req.nextUrl.protocol === "https:" ||
              req.headers.get("x-forwarded-proto") === "https",
          ),
        );
      return respond({ ready: true }, secret ? 201 : 200);
    }
    const uid = await identify(token);
    if (key === "GET /assessments/history")
      return respond(await history(uid, req.nextUrl.searchParams));
    if (key === "GET /assessments/current") return respond(await current(uid));
    if (key === "POST /assessments") {
      validate(z.strictObject({}), data);
      return respond(await createDraft(uid));
    }
    if (key === "POST /pay") return respond(await pay(uid, data));
    const [, group, id, action, n, ...extra] = path.split("/");
    if (
      group !== "assessments" ||
      !id ||
      !z.uuid().safeParse(id).success ||
      extra.length
    )
      missing();
    if (req.method === "PUT" && action === "steps" && n && /^[1-5]$/.test(n))
      return respond(await save(uid, id, Number(n), data));
    if (!n && req.method === "POST" && action === "funnel")
      return respond(await observe(uid, id, data));
    if (!n && req.method === "POST" && action === "simulate")
      return respond(await simulate(uid, id, data));
    if (!n && req.method === "POST" && action === "submit")
      return respond(await submit(uid, id, data));
    if (!n && req.method === "GET" && action === "report")
      return respond(await report(uid, id));
    return missing();
  } catch (error) {
    if (error instanceof Problem)
      return respond(
        {
          code: error.code,
          message: error.message,
          field: error.field,
          traceId,
        },
        error.status,
      );
    console.error(
      "Unexpected API error",
      traceId,
      error instanceof Error ? error.name : "unknown",
    );
    return respond(
      { code: "INTERNAL", message: "保存或读取失败，请稍后重试", traceId },
      500,
    );
  }
}
