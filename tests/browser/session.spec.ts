import { expect, test } from "@playwright/test";
import { db } from "../../lib/db";
import { Survey } from "./survey";

const database = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (database.hostname !== "127.0.0.1" || database.pathname !== "/fitpath_test")
  throw Error("Isolated test DB required");

for (const path of ["steps/3", "submit", "report", "pay"]) {
  test("real expiry before " + path, async ({ page }) => {
    const width = path === "pay" || path === "steps/3" ? 375 : 1440;
    await page.setViewportSize({ width, height: 850 });
    const s = new Survey(page);
    if (path === "steps/3") await s.body();
    else if (path === "pay") {
      await s.preview();
      await s.click("查看完整报告");
    } else {
      await s.begin(true);
      await s.click("周二");
    }
    const { id } = await (
      await page.request.get("/assessments/current")
    ).json();
    const writes: string[] = [];
    page.on("request", (req) => {
      if (/\/(pay|sessions|submit|steps\/\d)$/.test(req.url()))
        writes.push(new URL(req.url()).pathname);
    });
    await page.route(
      "**/" + path,
      async (route) => {
        const changed = await db.session.updateMany({
          where: { user: { assessments: { some: { id } } } },
          data: { expiresAt: new Date(0) },
        });
        expect(changed.count).toBe(1);
        await route.continue();
      },
      { times: 1 },
    );
    const failed = page.waitForResponse((r) => r.url().endsWith("/" + path));
    await s.click(
      path === "pay"
        ? "确认模拟支付"
        : path === "steps/3"
          ? "继续"
          : "生成报告",
    );
    const response = await failed;
    expect(response.status()).toBe(401);
    expect(
      await (await page.request.get("/assessments/current")).json(),
    ).toMatchObject({ code: "SESSION_EXPIRED" });
    const dialog = page.getByRole("dialog", { name: "会话已失效" });
    await expect(dialog).toContainText("新会话无法自动找回旧进度");
    if (path === "pay" || path === "submit")
      await page.screenshot({
        path: "output/session-expired-" + width + ".png",
        animations: "disabled",
      });
    const before = [...writes];
    await s.click("重新开始");
    await s.click("取消");
    const check = page.waitForResponse("**/assessments/current");
    await s.click("重试原会话");
    expect((await check).status()).toBe(401);
    await expect(dialog).toBeVisible();
    await page.reload();
    await expect(dialog).toBeVisible();
    expect(writes).toEqual(before);
    await s.click("重新开始");
    await s.click("确认重新开始");
    await expect(page.getByRole("button", { name: "减轻体重" })).toBeVisible();
    const fresh = await (await page.request.get("/assessments/current")).json();
    expect(fresh.id).not.toBe(id);
    expect(fresh).toMatchObject({ version: 0, answers: {}, next: 1 });
    expect(writes).toEqual([...before, "/sessions"]);
    expect(
      (await page.request.get("/assessments/" + id + "/report")).status(),
    ).toBe(404);
    expect(
      await db.paymentEvent.count({
        where: { user: { assessments: { some: { id } } } },
      }),
    ).toBe(0);
  });
}

test("offline preserves inputs and retries the same save", async ({
  page,
  context,
}) => {
  const s = new Survey(page);
  await s.body();
  const writes: unknown[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/steps/3")) writes.push(r.postDataJSON());
  });
  await context.setOffline(true);
  await s.click("继续");
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "连接失败",
  );
  await expect(page.getByRole("spinbutton", { name: /身高/ })).toHaveValue(
    "168",
  );
  await expect(page.getByRole("spinbutton", { name: /当前体重/ })).toHaveValue(
    "72",
  );
  await context.setOffline(false);
  await s.click("继续");
  await expect(
    page.getByRole("heading", { name: "你的目标体重是多少？" }),
  ).toBeVisible();
  expect(writes).toHaveLength(2);
  expect(writes[0]).toEqual(writes[1]);
  await page.reload();
  await expect(page.getByRole("status")).toContainText("已恢复");
});

test("distinguishes invalid answers and concurrent edits", async ({ page }) => {
  const s = new Survey(page);
  await s.body();
  await page.route(
    "**/steps/3",
    (route) =>
      route.continue({
        postData: JSON.stringify({
          ...route.request().postDataJSON(),
          answers: { height: 0, weight: 72 },
        }),
      }),
    { times: 1 },
  );
  await s.click("继续");
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "请检查输入",
  );
  const { id, version } = await (
    await page.request.get("/assessments/current")
  ).json();
  expect(
    (
      await page.request.put("/assessments/" + id + "/steps/3", {
        data: {
          version,
          requestId: crypto.randomUUID(),
          answers: { height: 170, weight: 70 },
        },
      })
    ).status(),
  ).toBe(200);
  await s.click("继续");
  await expect(page.getByRole("dialog", { name: "进度冲突" })).toBeVisible();
  await s.click("读取最新进度");
  await expect(
    page.getByRole("heading", { name: "你的目标体重是多少？" }),
  ).toBeVisible();
});

test("retry checks the restored session without resending the form", async ({
  page,
}) => {
  const s = new Survey(page);
  await s.body();
  const { id } = await (await page.request.get("/assessments/current")).json();
  const where = { user: { assessments: { some: { id } } } };
  const original = await db.session.findFirstOrThrow({
    where,
    select: { expiresAt: true },
  });
  await db.session.updateMany({ where, data: { expiresAt: new Date(0) } });
  let saves = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/steps/3")) saves++;
  });
  await s.click("继续");
  await expect(page.getByRole("dialog", { name: "会话已失效" })).toBeVisible();
  await db.session.updateMany({ where, data: original });
  await s.click("重试原会话");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("spinbutton", { name: /身高/ })).toHaveValue(
    "168",
  );
  expect(saves).toBe(1);
  await s.click("继续");
  await expect(
    page.getByRole("heading", { name: "你的目标体重是多少？" }),
  ).toBeVisible();
  expect(saves).toBe(2);
});

test("dismiss after a lost payment response and refresh without replay", async ({
  page,
}) => {
  const s = new Survey(page);
  await s.preview();
  let payments = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/pay")) payments++;
  });
  await page.route(
    "**/pay",
    async (route) => {
      expect((await route.fetch()).status()).toBe(200);
      await route.abort();
    },
    { times: 1 },
  );
  await s.click("查看完整报告");
  await s.click("确认模拟支付");
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "连接失败",
  );
  await s.click("暂时跳过");
  await page.reload();
  await expect(page.getByText("完整报告", { exact: true })).toBeVisible();
  expect(payments).toBe(1);
});
