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
test("dismiss without payment and confirm only once on double click", async ({
  page,
}) => {
  const s = new Survey(page);
  await s.preview();
  const trigger = page.getByRole("button", { name: "查看完整报告" });
  const dialog = page.getByRole("dialog");
  let calls = 0;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/pay", async (route) => {
    calls++;
    await gate;
    await route.continue();
  });
  for (const action of ["关闭", "Escape", "暂时跳过"]) {
    await trigger.click();
    await expect(dialog.getByRole("button", { name: "关闭" })).toBeFocused();
    if (action === "Escape") await page.keyboard.press("Escape");
    else await s.click(action);
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    expect(calls).toBe(0);
  }
  await trigger.click();
  try {
    await dialog.getByRole("button", { name: "确认模拟支付" }).dblclick();
    await expect(
      dialog.getByRole("button", { name: /正在确认/ }),
    ).toBeDisabled();
    await expect(
      dialog.getByRole("button", { name: "暂时跳过" }),
    ).toBeDisabled();
    await expect.poll(() => calls).toBe(1);
  } finally {
    release();
  }
  await expect(dialog).toBeHidden();
  await expect(page.getByText("完整报告", { exact: true })).toBeVisible();
  expect(calls).toBe(1);
});
test("payment network error can be retried after commit", async ({ page }) => {
  const s = new Survey(page);
  await s.preview();
  const events: string[] = [];
  page.on("request", (request) => {
    if (request.url().endsWith("/pay"))
      events.push(request.postDataJSON().eventId);
  });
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
  expect(events).toHaveLength(2);
  expect(events[1]).toBe(events[0]);
});
for (const maintain of [true, false]) {
  test(`report wording and wrapping: ${maintain ? "maintain" : "lose"}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const s = new Survey(page);
    await s.begin(maintain);
    if (maintain) await expect(page.getByText(/72 kg → 72 kg/)).toBeVisible();
    await s.finish(maintain);
    const frequency = page.getByText("运动频率 · 每周 3 天");
    await expect(frequency).toBeVisible();
    // Inspect a fresh document even when Firefox would revalidate with a 304.
    await page.route(
      "/",
      (route) => {
        const headers = route.request().headers();
        delete headers["if-none-match"];
        delete headers["if-modified-since"];
        return route.continue({ headers });
      },
      { times: 1 },
    );
    const html = await page.reload();
    expect(html?.status()).toBe(200);
    expect(await html!.text()).not.toMatch(/"calories"|"targetDate"|"curve"/);
    await expect(frequency).toBeVisible();
    await expect(page.getByText("体重（kg）÷ 身高（m）²")).toBeVisible();
    await expect(page.getByRole("definition")).toHaveText([
      "72 kg",
      maintain ? "72 kg" : "68 kg",
      maintain ? "目标一致" : "4 kg",
    ]);
    await expect(
      page.getByText(maintain ? /当前体重与目标一致/ : /目标比当前体重低 4 kg/),
    ).toBeVisible();
    await expect(page.getByRole("img", { name: /水平线|趋势/ })).toHaveCount(0);
    expect(await page.content()).not.toMatch(
      /"calories"|"targetDate"|"curve"|1970 kcal/,
    );
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: testInfo.outputPath("free-" + width + ".png"),
        fullPage: true,
      });
    }
    const wrong = maintain
      ? /预计|每周趋势|每周体重变化|0\.25|最后一周|周情景模拟|倒计时/
      : /目标状态|水平线|已在目标体重|维持当前体重|保持体重目标/;
    const main = page.getByRole("main");
    await expect(main).toContainText(
      maintain ? "查看目标体重水平线" : "查看每周体重变化趋势",
    );
    await expect(main).toContainText(maintain ? "目标状态" : "预计达成日期");
    await expect(main).not.toContainText(wrong);
    await s.click("查看完整报告");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText(
      maintain ? "目标体重水平线" : "预计日期",
    );
    await expect(dialog).not.toContainText(wrong);
    await expect(dialog.getByRole("listitem")).toContainText(
      maintain
        ? ["每日维持消耗", "目标状态", "稳定趋势"]
        : ["每日摄入估算", "预计日期", "每周趋势"],
    );
    await expect(dialog).toContainText("不会扣款");
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 });
      await expect(
        dialog.getByRole("button", { name: "暂时跳过" }),
      ).toBeInViewport({ ratio: 1 });
      expect(
        await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true);
      await page.screenshot({
        path: testInfo.outputPath("unlock-" + width + ".png"),
      });
    }
    await s.click("确认模拟支付");
    await expect(main).toContainText(
      maintain ? "已在目标体重" : "预计达成日期",
    );
    await expect(main).toContainText(
      maintain ? "维持当前体重" : "16 周情景模拟",
    );
    await expect(
      page.getByRole("heading", {
        name: maintain ? "保持体重目标" : "每周体重变化趋势",
        exact: true,
      }),
    ).toBeVisible();
    const chart = page.getByRole("img", {
      name: maintain
        ? "水平线表示目标体重保持在 72 千克"
        : "每周体重趋势，从 72 到 68 千克",
      exact: true,
    });
    await expect(chart).toBeVisible();
    await expect(main).not.toContainText(wrong);
    const note = page.getByText(
      maintain
        ? "水平线表示目标体重保持不变。实际体重可能上下波动。"
        : /模拟减重 4 kg，最后一周减少 0\.25 kg/,
      { exact: true },
    );
    await expect(note).toBeVisible();
    expect(
      await note.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return new Set(Array.from(range.getClientRects(), (r) => r.top)).size;
      }),
    ).toBeGreaterThan(1);
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 });
      await expect
        .poll(() => chart.locator("svg").evaluate((el) => el.clientWidth))
        .toBeGreaterThan(width === 375 ? 200 : 500);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: testInfo.outputPath(`report-${width}.png`),
        fullPage: true,
      });
    }
  });
}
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
  await s.fill("目标体重", "68.1");
  await s.click("继续");
  await s.click("暂时不运动");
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
  await expect(page.getByText("3.9 kg", { exact: true })).toBeVisible();
  await expect(page.getByText("运动频率 · 每周 0 天")).toBeVisible();
});
