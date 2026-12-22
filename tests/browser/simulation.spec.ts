import { test, expect } from "@playwright/test";
import { Survey } from "./survey";
for (const maintain of [false, true]) {
  test(
    "frequency comparison " + (maintain ? "maintain" : "lose"),
    async ({ page }, info) => {
      const s = new Survey(page);
      await s.begin(maintain);
      await s.finish(maintain);
      const toggle = page.getByRole("button", { name: "换一个运动频率试试" });
      await expect(toggle).toHaveCount(0);
      await s.purchase();
      const panel = page.getByRole("region", { name: "运动频率模拟" });
      const day = (n: number) =>
        panel.getByRole("button", { name: n + " 天", exact: true });
      await toggle.click();
      await expect(day(3)).toHaveAttribute("aria-pressed", "true");
      await expect(panel).toContainText(
        maintain ? "维持目标和水平线不变" : "固定的体重变化周期",
      );
      await day(4).click();
      await expect(panel).toContainText("活动系数相同");
      await day(7).click();
      await expect(panel).toContainText(maintain ? "2407 kcal" : "2167 kcal");
      await expect(panel).toContainText(maintain ? "2189 kcal" : "1970 kcal");
      for (const width of [375, 1440]) {
        await page.setViewportSize({
          width,
          height: width === 375 ? 812 : 1000,
        });
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        await panel.screenshot({
          path: info.outputPath("simulation-" + width + ".png"),
        });
      }
      await s.click("关闭模拟");
      await expect(toggle).toBeFocused();
      await toggle.click();
      await expect(day(3)).toHaveAttribute("aria-pressed", "true");
      await expect(panel).toContainText("当前为原报告");
      await page.reload();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(
        page
          .getByRole("definition")
          .filter({ hasText: maintain ? "2189" : "1970" }),
      ).toBeVisible();
    },
  );
}
test("late responses cannot replace a later choice or reopen a closed simulation", async ({
  page,
}) => {
  const s = new Survey(page);
  await s.preview();
  await s.purchase();
  const panel = page.getByRole("region", { name: "运动频率模拟" });
  const toggle = panel.getByRole("button", { name: "换一个运动频率试试" });
  await toggle.click();
  for (const close of [false, true]) {
    let release!: () => void;
    const gate = new Promise<void>((r) => {
      release = r;
    });
    let ready!: () => void;
    const waiting = new Promise<void>((r) => {
      ready = r;
    });
    await page.route(
      "**/simulate",
      async (route) => {
        const response = await route.fetch();
        ready();
        await gate;
        await route.fulfill({ response });
      },
      { times: 1 },
    );
    const late = page.waitForResponse(
      (r) =>
        r.url().endsWith("/simulate") && r.request().postDataJSON().days === 0,
    );
    await s.click("0 天");
    await waiting;
    try {
      if (close) {
        await s.click("关闭模拟");
        await toggle.click();
      } else {
        await s.click("7 天");
        await expect(panel).toContainText("2167 kcal");
      }
    } finally {
      release();
    }
    await (await late).finished();
    await page.evaluate(
      () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    );
    await expect(panel).not.toContainText("1576 kcal");
    await expect(panel).toContainText(close ? "当前为原报告" : "2167 kcal");
  }
  await page.route("**/simulate", (route) => route.abort(), { times: 1 });
  await s.click("0 天");
  await s.click("重试模拟");
  await expect(panel).toContainText("1576 kcal");
});

test("zero-day baseline survives all frequency changes, close and reload", async ({
  page,
}) => {
  const survey = new Survey(page);
  await survey.begin();
  await survey.fill("目标体重", "68");
  await survey.click("继续");
  await survey.click("暂时不运动");
  await survey.click("生成报告");
  await survey.purchase();
  const panel = page.getByRole("region", { name: "运动频率模拟" });
  const toggle = panel.getByRole("button", { name: "换一个运动频率试试" });
  const day = (n: number) =>
    panel.getByRole("button", { name: n + " 天", exact: true });
  const original = panel.getByText(/原报告 · 每周 0 天/);
  const simulated = panel.getByText(/模拟 · 每周/);
  await toggle.click();
  await expect(day(0)).toHaveAttribute("aria-pressed", "true");
  const expected = [1576, 1773, 1773, 1970, 1970, 2167, 2167, 2167];
  for (const n of [1, 2, 3, 4, 5, 6, 7, 0]) {
    await day(n).click();
    await expect(simulated).toContainText("模拟 · 每周 " + n + " 天");
    await expect(simulated).toContainText(expected[n] + " kcal");
    await expect(original).toContainText("1576 kcal");
  }
  await day(7).click();
  await expect(simulated).toContainText("2167 kcal");
  await toggle.click();
  await toggle.click();
  await expect(day(0)).toHaveAttribute("aria-pressed", "true");
  await expect(simulated).toContainText("1576 kcal");
  await page.reload();
  await toggle.click();
  await expect(day(0)).toHaveAttribute("aria-pressed", "true");
  await expect(original).toContainText("1576 kcal");
});
