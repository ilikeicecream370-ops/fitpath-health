import { test, expect } from "@playwright/test";
import { Survey } from "./survey";

for (const [width, height] of [
  [375, 812],
  [1440, 900],
] as const) {
  test.describe("age " + width, () => {
    test.use({ viewport: { width, height }, hasTouch: width === 375 });
    test("adjust and restore", async ({ page }, info) => {
      const survey = new Survey(page);
      let saves = 0;
      page.on("request", (request) => {
        if (request.url().endsWith("/steps/2")) saves++;
      });
      await page.goto("/");
      await survey.click("减轻体重");
      await page.getByLabel("女", { exact: true }).check();
      const age = page.getByRole("spinbutton", { name: "年龄" });
      const slider = page.getByRole("slider", { name: "滑动调节年龄" });
      const plus = page.getByRole("button", { name: "年龄加一" });
      const minus = page.getByRole("button", { name: "年龄减一" });
      const error = page.getByText("请输入 20 至 78 之间的整数年龄");
      await expect(age).toHaveValue("");
      await expect(slider).toHaveAttribute("aria-valuetext", "未填写");
      await page.screenshot({ path: info.outputPath("empty.png") });
      await survey.click("继续");
      await expect(error).toBeVisible();
      for (const value of ["19", "79", "30.5", ""]) {
        await age.fill(value);
        await expect(error).toBeVisible();
        await survey.click("继续");
        await expect(age).toHaveValue(value);
      }
      await age.fill("20");
      await expect(error).toHaveCount(0);
      await expect(minus).toBeDisabled();
      await expect(slider).toHaveValue("20");
      if (width === 375) await plus.tap();
      else await plus.press("Enter");
      await expect(age).toHaveValue("21");
      await expect(slider).toHaveValue("21");
      await age.fill("78");
      await expect(plus).toBeDisabled();
      await expect(slider).toHaveValue("78");
      if (width === 375) await minus.tap();
      else await minus.press("Space");
      await expect(age).toHaveValue("77");
      await slider.press("Home");
      await expect(age).toHaveValue("20");
      await slider.press("End");
      await expect(age).toHaveValue("78");
      await slider.press("ArrowLeft");
      await expect(age).toHaveValue("77");
      await age.fill("");
      await expect(slider).toHaveAttribute("aria-valuetext", "未填写");
      const rect = await slider.boundingBox();
      if (!rect) throw Error("slider missing");
      const y = rect.y + rect.height / 2;
      if (width === 375) {
        await page.touchscreen.tap(rect.x + rect.width / 2, y);
      } else {
        await page.mouse.move(rect.x + 8, y);
        await page.mouse.down();
        await page.mouse.move(rect.x + rect.width / 2, y, { steps: 12 });
        await page.mouse.up();
      }
      await expect(age).toHaveValue("49");
      await expect(slider).toHaveValue("49");
      await expect(error).toHaveCount(0);
      expect(saves).toBe(0);
      await page.screenshot({ path: info.outputPath("adjusted.png") });
      await survey.click("继续");
      await expect(
        page.getByRole("heading", { name: "你现在的身高和体重？" }),
      ).toBeVisible();
      expect(saves).toBe(1);
      await page.reload();
      await survey.click("上一步");
      await expect(age).toHaveValue("49");
      await expect(slider).toHaveValue("49");
    });
  });
}
