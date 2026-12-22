import { test, expect } from "@playwright/test";
import { Survey } from "./survey";

for (const [width, height] of [
  [375, 812],
  [1440, 900],
] as const) {
  test("live BMI at " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    const s = new Survey(page);
    let writes = 0;
    page.on("request", (r) => {
      if (r.url().endsWith("/steps/3")) writes++;
    });
    await page.goto("/");
    await s.click("减轻体重");
    await page.getByLabel("女", { exact: true }).check();
    await s.fill("年龄", "30");
    await s.click("继续");
    const h = page.getByRole("spinbutton", { name: "身高" });
    const w = page.getByRole("spinbutton", { name: "当前体重" });
    const card = page.getByText("BMI 预览", { exact: true });
    const main = page.getByRole("main");
    await expect(h).toBeVisible();
    await expect(card).toHaveCount(0);
    await h.fill("168");
    await expect(card).toHaveCount(0);
    await w.fill("72");
    await expect(card).toBeInViewport({ ratio: 1 });
    await expect(main.getByText("25.5", { exact: true })).toBeVisible();
    await expect(main).toContainText("体重（kg）÷ 身高（m）²");
    await expect(page.getByRole("button", { name: "继续" })).toBeInViewport({
      ratio: 1,
    });
    await page.screenshot({
      path: info.outputPath("preview.png"),
      fullPage: true,
    });
    await s.click("当前体重加 0.1");
    await expect(main.getByText("25.5", { exact: true })).toBeVisible();
    await page.getByRole("slider", { name: "当前体重刻度尺" }).press("PageUp");
    await expect(main.getByText("25.9", { exact: true })).toBeVisible();
    await w.fill("72");
    for (const [input, restore, bad] of [
      [h, "168", ["", "0", "99.9", "250.1", "168.55"]],
      [w, "72", ["", "0", "29.9", "300.1", "72.33"]],
    ] as const) {
      for (const value of bad) {
        await input.fill(value);
        await expect(card).toHaveCount(0);
        await expect(main).not.toContainText(/NaN|Infinity|25\.5/);
        await input.fill(restore);
        await expect(card).toBeVisible();
      }
    }
    expect(writes).toBe(0);
    await s.click("继续");
    await expect(
      page.getByRole("heading", { name: "你的目标体重是多少？" }),
    ).toBeVisible();
    await page.reload();
    await s.click("上一步");
    await expect(main.getByText("25.5", { exact: true })).toBeVisible();
    expect(writes).toBe(1);
  });
}
