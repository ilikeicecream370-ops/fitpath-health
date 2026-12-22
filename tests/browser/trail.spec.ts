import { test, expect, type Page } from "@playwright/test";
import { Survey } from "./survey";

async function station(page: Page, step: number, name: string) {
  const trail = page.getByRole("list", { name: "测评山径" });
  await expect(trail.getByRole("listitem")).toHaveCount(5);
  await expect(trail.locator('[aria-current="step"]')).toHaveText(name);
  await expect(trail.getByRole("button")).toHaveCount(0);
  await expect(page.getByText("第 " + step + " 步，共 5 步")).toBeVisible();
  await expect(page.getByText(name + " · 正在编辑")).toBeVisible();
}

for (const [width, height] of [
  [375, 812],
  [1440, 900],
] as const) {
  test("trail and resume at " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const s = new Survey(page);
    await s.begin();
    await page.reload();
    await station(page, 4, "目标体重");
    await expect(page.getByRole("status")).toHaveText(
      "已恢复上次进度，继续填写目标体重",
    );
    await page.screenshot({
      path: info.outputPath("resume.png"),
      fullPage: true,
    });
    await s.fill("目标体重", "80");
    await s.click("继续");
    await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
    await station(page, 4, "目标体重");
    await s.click("上一步");
    await station(page, 3, "身体数据");
    await expect(page.getByRole("status")).toHaveCount(0);
    await page.screenshot({
      path: info.outputPath("body.png"),
      fullPage: true,
    });
    await s.click("继续");
    await station(page, 4, "目标体重");
  });
}
test("maintenance bypasses read-only confirmation in both directions", async ({
  page,
}) => {
  const s = new Survey(page);
  await s.begin(true);
  await station(page, 5, "运动习惯");
  await expect(
    page.getByRole("listitem", { name: "目标体重，已保存" }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByRole("status")).toHaveText(
    "已恢复上次进度，继续填写运动习惯",
  );
  await s.click("上一步");
  await station(page, 3, "身体数据");
  await s.fill("当前体重", "75");
  await s.click("继续");
  await station(page, 5, "运动习惯");
  await expect(page.getByText(/75 kg → 75 kg/)).toBeVisible();
});
