import { expect, test } from "@playwright/test";
import { Survey } from "./survey";
for (const width of [375, 1440]) {
  test("loss target " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 850 });
    const s = new Survey(page);
    await s.begin();
    const slider = page.getByRole("slider");
    await expect(slider).toHaveAttribute("min", "52.3");
    await expect(slider).toHaveAttribute("max", "71.9");
    const field = page.getByRole("spinbutton", { name: /目标体重/ });
    for (const [value, reason] of [
      ["52.2", "BMI"],
      ["68.12", "一位小数"],
      ["301", "300"],
      ["72", "低于当前"],
    ] as const) {
      await field.fill(value);
      await expect(field).toHaveValue(value);
      await expect(page.getByRole("main").getByRole("alert")).toContainText(
        reason,
      );
    }
    await field.fill("68.1");
    await expect(slider).toHaveValue("68.1");
    await slider.press("ArrowLeft");
    await expect(field).toHaveValue("68");
    await expect(page.getByText("72 → 68 kg，相差 4 kg")).toBeVisible();
    await expect(page.getByText(/预计达成日期|\d{4}-\d\d-\d\d/)).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: info.outputPath("target.png"),
      fullPage: true,
    });
    await s.click("继续");
    await expect(page.getByRole("combobox", { name: "按天数" })).toBeVisible();
    await s.click("上一步");
    await expect(field).toHaveValue("68");
    await s.click("上一步");
    await s.fill("身高", "170");
    await s.click("继续");
    await expect(field).toHaveValue("");
    await s.click("上一步");
    await s.fill("当前体重", "50");
    await s.click("继续");
    await expect(page.getByText(/没有符合/)).toBeVisible();
    await s.click("上一步");
    await expect(page.getByRole("spinbutton", { name: "身高" })).toBeVisible();
  });
}
