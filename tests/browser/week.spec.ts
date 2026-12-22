import { test, expect } from "@playwright/test";
import { Survey } from "./survey";

for (const width of [375, 1440]) {
  test.describe("week " + width, () => {
    test.use({ viewport: { width, height: 900 }, hasTouch: width === 375 });
    test("calendar and count share one answer", async ({ page }, info) => {
      const s = new Survey(page);
      await s.begin(true);
      const count = page.getByRole("combobox", { name: "按天数" });
      const grid = page.getByRole("group", { name: "运动周历" });
      const lit = grid.getByRole("button", { pressed: true });
      const answers: unknown[] = [];
      page.on("request", (r) => {
        if (r.url().endsWith("/steps/5"))
          answers.push(r.postDataJSON().answers);
      });
      await expect(count).toHaveValue("");
      await s.click("生成报告");
      await expect(count).toBeFocused();
      await s.click("暂时不运动");
      await expect(count).toHaveValue("0");
      await expect(page.getByText("每周已选 0 天")).toBeVisible();
      await s.click("清空");
      await expect(count).toHaveValue("");
      const monday = grid.getByRole("button", { name: "周一" });
      await monday.press("Space");
      await expect(count).toHaveValue("1");
      await monday.press("Enter");
      await expect(count).toHaveValue("");
      for (const name of ["周一", "周三", "周六"]) {
        const day = grid.getByRole("button", { name });
        if (width === 375) await day.tap();
        else await day.press("Space");
      }
      await expect(lit).toHaveCount(3);
      await expect(count).toHaveValue("3");
      await expect(page.getByText("每周已选 3 天")).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: info.outputPath("week.png"),
        fullPage: true,
        animations: "disabled",
      });
      await s.click("周三");
      await expect(count).toHaveValue("2");
      await count.selectOption("3");
      await expect(lit).toHaveCount(0);
      for (const day of await grid.getByRole("button").all()) await day.click();
      await expect(lit).toHaveCount(7);
      await expect(count).toHaveValue("7");
      await s.click("生成报告");
      await expect(page.getByText("免费预览", { exact: true })).toBeVisible();
      expect(answers).toEqual([{ days: 7 }]);
    });
  });
}

for (const days of [0, 3]) {
  test("restore only the count " + days, async ({ page }, info) => {
    const s = new Survey(page);
    await s.begin();
    await s.fill("目标体重", "68");
    await s.click("继续");
    if (days === 0) await s.click("暂时不运动");
    else for (const day of ["周二", "周四", "周日"]) await s.click(day);
    await page.route("**/submit", (route) => route.abort(), { times: 1 });
    const saved = page.waitForRequest("**/steps/5");
    await s.click("生成报告");
    expect((await saved).postDataJSON().answers).toEqual({ days });
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "连接失败",
    );
    await page.reload();
    await expect(page.getByRole("combobox")).toHaveValue(String(days));
    await expect(page.getByText(/只保存每周天数/)).toBeVisible();
    await expect(
      page
        .getByRole("group", { name: "运动周历" })
        .getByRole("button", { pressed: true }),
    ).toHaveCount(0);
    await page.screenshot({
      path: info.outputPath("restore.png"),
      fullPage: true,
    });
    await page.getByRole("combobox").selectOption("2");
    const changed = page.waitForRequest("**/steps/5");
    await s.click("生成报告");
    expect((await changed).postDataJSON().answers).toEqual({ days: 2 });
    await expect(page.getByText("免费预览", { exact: true })).toBeVisible();
  });
}
