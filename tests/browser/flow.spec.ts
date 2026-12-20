import { test, expect } from "@playwright/test";
import { Survey } from "./survey";
test("close after step 3, restore, dismiss, pay and reload", async ({
  page,
  context,
}) => {
  await new Survey(page).begin();
  await page.close();
  const tab = await context.newPage();
  await tab.goto("/");
  const s = new Survey(tab);
  await expect(tab.getByRole("status")).toContainText("已恢复");
  const preview = tab.waitForResponse((r) => r.url().endsWith("/report"));
  await s.finish();
  const before = await (await preview).json();
  expect(Object.keys(before).sort()).toEqual([
    "access",
    "bmi",
    "createdAt",
    "goal",
    "locked",
    "message",
    "reportId",
    "target",
    "weight",
  ]);
  await expect(tab.getByText("25.5", { exact: false })).toBeVisible();
  await s.click("查看完整报告");
  await s.click("关闭");
  await expect(tab.getByText("免费预览", { exact: true })).toBeVisible();
  const paid = tab.waitForResponse((r) => r.url().endsWith("/report"));
  await s.purchase();
  expect(await (await paid).json()).toMatchObject({
    reportId: before.reportId,
    calories: 1970,
    access: "active",
  });
  await tab.reload();
  await expect(tab.getByText("1970", { exact: false })).toBeVisible();
  await expect(tab.getByRole("img", { name: /每周体重趋势/ })).toBeVisible();
});
test("lost save confirmation can be retried without creating a second write", async ({
  page,
}) => {
  await page.route(
    "**/steps/1",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await page.goto("/");
  const s = new Survey(page);
  await s.click("减轻体重");
  await expect(
    page.getByRole("alert").filter({ hasText: "连接失败" }),
  ).toBeVisible();
  await s.click("减轻体重");
  await expect(page.getByText("个人信息", { exact: true })).toBeVisible();
  const current = await page.request.get("/assessments/current");
  expect(await current.json()).toMatchObject({ version: 1, next: 2 });
});
test("payment network error can be retried after commit", async ({ page }) => {
  const s = new Survey(page);
  await s.preview();
  await page.route(
    "**/pay",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await s.click("查看完整报告");
  await s.click("确认模拟支付");
  await expect(
    page.getByRole("alert").filter({ hasText: "连接失败" }),
  ).toBeVisible();
  await s.click("重试模拟支付");
  await expect(page.getByText("完整报告", { exact: true })).toBeVisible();
});
test("mobile maintain path and no horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const s = new Survey(page);
  await s.begin(true);
  await expect(page.getByRole("spinbutton")).toHaveValue("72");
  await s.finish(true);
  await s.purchase();
  await expect(page.getByText("已在目标体重")).toBeVisible();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(375);
});
test("failed target stays editable and prior steps can change", async ({
  page,
}) => {
  const s = new Survey(page);
  await s.begin();
  await s.fill("目标体重", "80");
  await s.click("继续");
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "低于当前体重",
  );
  await expect(page.getByRole("spinbutton")).toHaveValue("80");
  await s.click("上一步");
  await s.fill("当前体重", "75");
  await s.click("继续");
  await expect(page.getByText(/当前体重 75 kg/)).toBeVisible();
});
test("new user cannot read another report and initial HTML contains no paid values", async ({
  page,
  browser,
  baseURL,
}) => {
  const s = new Survey(page);
  await s.preview();
  const current = await (await page.request.get("/assessments/current")).json();
  const other = await browser.newContext({ baseURL });
  try {
    expect((await other.request.post("/sessions", { data: {} })).status()).toBe(
      201,
    );
    expect(
      (
        await other.request.get("/assessments/" + current.id + "/report")
      ).status(),
    ).toBe(404);
    expect(await (await other.request.get("/")).text()).not.toMatch(
      /"calories"|"targetDate"|"curve"/,
    );
  } finally {
    await other.close();
  }
});
test("submission response lost after commit reuses existing report", async ({
  page,
}) => {
  const s = new Survey(page);
  await s.begin();
  await s.fill("目标体重", "68");
  await s.click("继续");
  await page.getByLabel("0 天", { exact: true }).check();
  await page.route(
    "**/submit",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await s.click("生成报告");
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "连接失败",
  );
  await s.click("生成报告");
  await expect(page.getByText("免费预览", { exact: true })).toBeVisible();
});
