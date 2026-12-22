import { test, expect } from "@playwright/test";
import { Survey } from "./survey";

for (const mode of ["lose", "maintain", "unknown"]) {
  test("calculation notes " + mode, async ({ page }, info) => {
    const survey = new Survey(page);
    const maintain = mode === "maintain";
    await page.setViewportSize({ width: 375, height: 812 });
    await survey.begin(maintain);
    await survey.finish(maintain);
    const toggle = page.getByText("这些结果如何计算？", { exact: true });
    const notes = page.locator("details").filter({ has: toggle });
    await expect(notes).not.toHaveAttribute("open", "");
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(notes).toContainText("四舍五入到一位小数");
    await expect(notes).toContainText(
      maintain ? "目标与当前体重一致" : "减去目标体重",
    );
    await expect(notes).not.toContainText(
      /demo-v1|活动系数|静息|0\.25|kcal|UTC|曲线|预计/,
    );
    async function capture(stage: string) {
      for (const width of [375, 1440]) {
        await page.setViewportSize({
          width,
          height: width === 375 ? 812 : 1000,
        });
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(width);
        await notes.screenshot({
          path: info.outputPath(stage + "-" + width + ".png"),
        });
      }
    }
    if (mode === "lose") await capture("free");
    if (mode === "unknown") {
      await page.route("**/report", async (route) => {
        const response = await route.fetch();
        await route.fulfill({
          response,
          json: { ...(await response.json()), algorithm: "future-version" },
        });
      });
    }
    await survey.purchase();
    await expect(notes).not.toHaveAttribute("open", "");
    await toggle.click();
    await expect(notes).toHaveAttribute("open", "");
    await expect(notes).toContainText("不保证个人结果");
    if (mode === "unknown") {
      await expect(notes).toContainText("无法确认");
      await expect(notes).not.toContainText(
        /demo-v1|未来|future-version|0\.25|系数|四舍五入|90%|UTC/,
      );
    } else {
      await expect(notes).toContainText("demo-v1");
      await expect(notes).toContainText("男性再加 5，女性再减 161");
      await expect(notes.getByRole("cell")).toHaveText([
        "0",
        "1–2",
        "3–4",
        "5–7",
        "1.20",
        "1.35",
        "1.50",
        "1.65",
      ]);
      await expect(notes).toContainText("运动天数只影响热量估算");
      await expect(notes).toContainText("四舍五入到整数 kcal");
      await expect(notes).toContainText(maintain ? "100%" : "90%");
      await expect(notes).toContainText(maintain ? "不设达成期限" : "向上取整");
      await expect(notes).toContainText("UTC");
      await expect(notes).toContainText("7 天");
      if (maintain) await expect(notes).not.toContainText(/0\.25|90%|预计/);
      else await expect(notes).toContainText("0.25 kg，末周只减至目标");
    }
    await capture(mode);
    await toggle.click();
    await expect(notes).not.toHaveAttribute("open", "");
  });
}
