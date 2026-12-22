import { test, expect } from "@playwright/test";
import { Survey } from "./survey";

for (const width of [390, 1440]) {
  test("history preserves a new draft at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const survey = new Survey(page);
    await page.goto("/");
    await survey.click("历史测评");
    await expect(page.getByText(/还没有已提交/)).toBeVisible();
    await survey.click("继续测评");
    await survey.preview();
    await survey.click("重新测评");
    await survey.click("保持体重");
    await survey.fill("年龄", "36");
    await survey.click("历史测评");
    const row = page.getByRole("button", { name: /减轻体重.*查看报告/ });
    await expect(row).toBeVisible();
    await expect(page.getByRole("button", { name: /查看报告/ })).toHaveCount(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: "output/history-" + width + ".png",
      fullPage: true,
    });
    await row.click();
    await expect(page.getByText("免费预览", { exact: true })).toBeVisible();
    await survey.purchase();
    await survey.click("继续测评");
    await expect(page.getByRole("spinbutton", { name: /年龄/ })).toHaveValue(
      "36",
    );
    await page.reload();
    await expect(page.getByRole("spinbutton", { name: /年龄/ })).toBeVisible();
    await survey.click("历史测评");
    await row.click();
    await expect(page.getByText("完整报告", { exact: true })).toBeVisible();
  });
}

test("load more and reopen the oldest report after reassessment", async ({
  page,
}) => {
  const survey = new Survey(page);
  for (let i = 0; i < 7; i++) {
    if (i) await survey.click("重新测评");
    await survey.begin(i === 0);
    await survey.finish(i === 0);
  }
  await survey.click("历史测评");
  const rows = page.getByRole("button", { name: /查看报告/ });
  await expect(rows).toHaveCount(6);
  await survey.click("加载更多");
  await expect(rows).toHaveCount(7);
  await expect(page.getByRole("button", { name: "加载更多" })).toHaveCount(0);
  await page.screenshot({ path: "output/history-more.png", fullPage: true });
  await survey.click("保持体重 · 每周运动 3 天");
  await expect(page.getByText("免费预览", { exact: true })).toBeVisible();
  await survey.click("返回列表");
  await expect(rows).toHaveCount(7);
  await survey.click("返回报告");
  await expect(page.getByRole("button", { name: "重新测评" })).toBeVisible();
});
