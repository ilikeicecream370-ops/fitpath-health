import { expect, test, type Page } from "@playwright/test";
import { Survey } from "./survey";

async function current(page: Page) {
  const response = await page.request.get("/assessments/current");
  expect(response.status()).toBe(200);
  return response.json();
}

async function saveBody(s: Survey) {
  const result = s.page.waitForResponse("**/steps/3");
  await s.click("继续");
  return result;
}

for (const width of [375, 1440]) {
  test(
    "two tabs race on the same version " + width,
    async ({ page, context }) => {
      const other = await context.newPage();
      const tabs = [page, other];
      await Promise.all(
        tabs.map((tab) => tab.setViewportSize({ width, height: 900 })),
      );
      const a = new Survey(page),
        b = new Survey(other);
      await a.body();
      const initial = await current(page);
      const restored = other.waitForResponse("**/assessments/current");
      await other.goto("/");
      expect(await (await restored).json()).toEqual(initial);
      await b.fill("身高", "170");
      await b.fill("当前体重", "75");

      const writes: string[] = [];
      for (const tab of tabs)
        tab.on("request", (req) => {
          if (req.url().endsWith("/steps/3")) writes.push(req.url());
        });
      const results = await Promise.all([saveBody(a), saveBody(b)]);
      expect(results.map((r) => r.status()).sort()).toEqual([200, 409]);
      const [winner, loser] = results[0].ok()
        ? [results[0], results[1]]
        : [results[1], results[0]];
      const accepted = winner.request().postDataJSON();
      const rejected = loser.request().postDataJSON();
      expect(accepted.answers).not.toEqual(rejected.answers);
      expect(accepted.requestId).not.toBe(rejected.requestId);
      for (const r of results) {
        expect(new URL(r.url()).pathname).toBe(
          "/assessments/" + initial.id + "/steps/3",
        );
        expect(r.request().postDataJSON().version).toBe(initial.version);
      }
      expect(await loser.json()).toMatchObject({
        code: "CONFLICT",
        traceId: expect.any(String),
      });
      const saved = await winner.json();
      expect(saved).toMatchObject({
        version: initial.version + 1,
        answers: accepted.answers,
      });
      expect(await current(page)).toEqual(saved);

      // Reuse the last request ID with identical answers, then change the payload.
      const replay = await page.request.put(winner.url(), { data: accepted });
      expect(replay.status()).toBe(200);
      expect(await replay.json()).toEqual(saved);
      const changed = await page.request.put(winner.url(), {
        data: { ...accepted, answers: rejected.answers },
      });
      expect(changed.status()).toBe(409);
      expect(await changed.json()).toMatchObject({
        code: "CONFLICT",
        message: "请求编号已使用",
      });
      expect(await current(page)).toEqual(saved);

      const stale = winner === results[0] ? b : a;
      const dialog = stale.page.getByRole("dialog", { name: "进度冲突" });
      await expect(dialog).toContainText("本页的修改未保存");
      await expect(
        dialog.getByRole("button", { name: "读取最新进度" }),
      ).toBeInViewport();
      await stale.page.screenshot({
        path: "output/conflict-" + width + ".png",
        animations: "disabled",
      });
      if (width === 375) {
        await stale.page.route(
          "**/assessments/current",
          (route) => route.abort(),
          { times: 1 },
        );
        await stale.click("读取最新进度");
        await expect(dialog.getByRole("alert")).toContainText("连接失败");
      }
      const read = stale.page.waitForResponse("**/assessments/current");
      await stale.click("读取最新进度");
      expect(await (await read).json()).toEqual(saved);
      await expect(dialog).toBeHidden();
      await stale.fill("目标体重", "68");
      await stale.click("继续");
      await expect(
        stale.page.getByRole("region", { name: "提交前摘要" }),
      ).toContainText(accepted.answers.weight + " kg → 68 kg");
      expect(await current(page)).toMatchObject({
        version: initial.version + 2,
        answers: { ...accepted.answers, target: 68 },
      });
      expect(writes).toHaveLength(2);
    },
  );
}

test("a submitted report stays immutable while the other tab edits", async ({
  page,
  context,
}) => {
  const a = new Survey(page);
  await a.begin();
  const other = await context.newPage();
  const b = new Survey(other);
  await other.goto("/");
  await b.fill("目标体重", "65");
  await a.finish();
  const submitted = await current(page);
  expect(submitted).toMatchObject({
    status: "submitted",
    answers: { target: 68 },
  });
  const report = await (
    await page.request.get("/assessments/" + submitted.id + "/report")
  ).json();
  const writes: string[] = [];
  other.on("request", (req) => {
    if (req.method() === "PUT" || req.url().endsWith("/submit"))
      writes.push(req.method());
  });
  const failed = other.waitForResponse("**/steps/4");
  await b.click("继续");
  const response = await failed;
  expect(response.status()).toBe(409);
  expect(await response.json()).toMatchObject({
    code: "CONFLICT",
    message: "报告已生成，无法修改原测评",
  });
  await expect(other.getByRole("dialog", { name: "进度冲突" })).toContainText(
    "报告已生成",
  );
  const loaded = other.waitForResponse("**/report");
  await b.click("读取最新进度");
  expect(await (await loaded).json()).toEqual(report);
  await expect(other.getByText("免费预览", { exact: true })).toBeVisible();
  expect(await current(other)).toEqual(submitted);
  expect(writes).toEqual(["PUT"]);
});

test("an edit between the last save and submit requires a fresh review", async ({
  page,
  context,
}) => {
  const a = new Survey(page);
  await a.begin(true);
  await a.click("周二");
  const other = await context.newPage();
  const b = new Survey(other);
  let submits = 0;
  page.on("request", (req) => {
    if (req.url().endsWith("/submit")) submits++;
  });
  await page.route(
    "**/submit",
    async (route) => {
      await other.goto("/");
      await b.click("修改个人资料");
      await b.fill("年龄", "35");
      await b.click("保存修改");
      await expect(
        other.getByRole("region", { name: "提交前摘要" }),
      ).toContainText("35 岁");
      await route.continue();
    },
    { times: 1 },
  );
  const failed = page.waitForResponse("**/submit");
  await a.click("生成报告");
  const response = await failed;
  expect(response.status()).toBe(409);
  expect(await response.json()).toMatchObject({ code: "CONFLICT" });
  await expect(page.getByRole("dialog", { name: "进度冲突" })).toContainText(
    "本次提交未完成",
  );
  await a.click("读取最新进度");
  await expect(page.getByRole("region", { name: "提交前摘要" })).toContainText(
    "35 岁",
  );
  expect(await current(page)).toMatchObject({
    status: "draft",
    answers: { age: 35, days: 1 },
  });
  expect(submits).toBe(1);
  await a.click("生成报告");
  await expect(page.getByText("免费预览", { exact: true })).toBeVisible();
  expect(submits).toBe(2);
});
