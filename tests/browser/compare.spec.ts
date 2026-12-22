import { test, expect } from "@playwright/test";
import { Survey } from "./survey";

for (const width of [390, 1440]) {
  test(
    "compare owned reports from earlier to later at " + width,
    async ({ page }) => {
      const survey = new Survey(page);
      await page.setViewportSize({ width, height: 900 });
      await survey.preview();
      await survey.click("历史测评");
      await expect(page.getByText(/再完成一次测评/)).toBeVisible();
      await expect(page.getByRole("checkbox")).toHaveCount(0);
      await survey.click("返回报告");
      await survey.click("重新测评");
      await survey.body(true);
      await survey.fill("当前体重", "70.5");
      await survey.click("继续");
      await page.getByRole("combobox", { name: "按天数" }).selectOption("5");
      await survey.click("生成报告");
      await expect(page.getByText("免费预览", { exact: true })).toBeVisible();
      if (width === 1440) await survey.purchase();
      await survey.click("历史测评");
      const latest = page.getByRole("checkbox", { name: /选择第1份/ });
      const older = page.getByRole("checkbox", { name: /选择第2份/ });
      const compare = page.getByRole("button", { name: "对比测评" });
      await latest.check();
      await latest.uncheck();
      await expect(compare).toBeDisabled();
      await latest.check();
      await expect(compare).toBeDisabled();
      await older.check();
      await page.screenshot({
        path: "output/compare-select-" + width + ".png",
        fullPage: true,
      });
      await compare.click();
      const table = page.getByRole("table");
      await expect(
        table.getByRole("row").filter({ hasText: "−1.5 kg" }).getByRole("cell"),
      ).toHaveText(["72", "70.5", "−1.5 kg"]);
      await expect(
        table.getByRole("row").filter({ hasText: "BMI" }).getByRole("cell"),
      ).toHaveText(["25.5", "25", "−0.5 kg/m²"]);
      await expect(table.getByText("+2 天/周")).toBeVisible();
      await expect(table.getByText("+2.5 kg")).toBeVisible();
      await expect(table.getByText("保持体重")).toBeVisible();
      await expect(table.getByText(/热量|预计日期/)).toHaveCount(0);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: "output/compare-" + width + ".png",
        fullPage: true,
      });
      await survey.click("返回列表");
      await expect(older).toBeChecked();
      await survey.click("返回报告");
      await expect(
        page.getByRole("button", { name: "重新测评" }),
      ).toBeVisible();
    },
  );
}

test("identical answers are flat and a third selection is blocked", async ({
  page,
}) => {
  const survey = new Survey(page);
  for (let i = 0; i < 3; i++) {
    if (i) await survey.click("重新测评");
    await survey.preview();
  }
  await survey.click("历史测评");
  await page.getByRole("checkbox", { name: /选择第3份/ }).check();
  await page.getByRole("checkbox", { name: /选择第1份/ }).check();
  await expect(
    page.getByRole("checkbox", { name: /选择第2份/ }),
  ).toBeDisabled();
  await survey.click("对比测评");
  await expect(page.getByRole("table").getByText("持平")).toHaveCount(5);
  await survey.click("重新选择");
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "对比测评" })).toBeDisabled();
});
