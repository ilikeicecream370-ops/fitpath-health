import { test, expect } from "@playwright/test";
import { Survey } from "./survey";
for (const [width, height] of [
  [375, 812],
  [1440, 900],
] as const) {
  test.describe("rulers " + width, () => {
    test.use({ viewport: { width, height }, hasTouch: width === 375 });
    test("measure, drag and restore", async ({ page }, info) => {
      const survey = new Survey(page);
      let saves = 0;
      page.on("request", (r) => {
        if (r.url().endsWith("/steps/3")) saves++;
      });
      await page.goto("/");
      await survey.click("减轻体重");
      await page.getByLabel("女", { exact: true }).check();
      await survey.fill("年龄", "30");
      await survey.click("继续");
      const h = page.getByRole("spinbutton", { name: "身高" });
      const w = page.getByRole("spinbutton", { name: "当前体重" });
      const hr = page.getByRole("slider", { name: "身高刻度尺" });
      const wr = page.getByRole("slider", { name: "当前体重刻度尺" });
      for (const input of [h, w]) await expect(input).toHaveValue("");
      for (const slider of [hr, wr])
        await expect(slider).toHaveAttribute("aria-valuetext", "未填写");
      await page.screenshot({
        path: info.outputPath("empty.png"),
        fullPage: true,
      });
      await h.fill("168.5");
      await w.fill("72.3");
      await expect(hr).toHaveAttribute("aria-valuenow", "168.5");
      await expect(wr).toHaveAttribute("aria-valuenow", "72.3");
      await page.screenshot({
        path: info.outputPath("values.png"),
        fullPage: true,
      });
      await w.press("Enter");
      const box = await hr.boundingBox();
      if (!box) throw Error("missing ruler");
      const x = box.x + box.width / 2,
        y = box.y + 22;
      if (width === 375) {
        const session = await page.context().newCDPSession(page);
        async function swipe(dx: number, dy: number) {
          await session.send("Input.dispatchTouchEvent", {
            type: "touchStart",
            touchPoints: [{ x, y }],
          });
          for (let i = 1; i <= 6; i++)
            await session.send("Input.dispatchTouchEvent", {
              type: "touchMove",
              touchPoints: [{ x: x + (dx * i) / 6, y: y + (dy * i) / 6 }],
            });
          await session.send("Input.dispatchTouchEvent", {
            type: "touchEnd",
            touchPoints: [],
          });
        }
        await swipe(-60, 0);
        await expect(h).toHaveValue("169.5");
        await page.setViewportSize({ width, height: 660 });
        await swipe(0, -100);
        await expect
          .poll(() => page.evaluate(() => scrollY))
          .toBeGreaterThan(0);
        await expect(h).toHaveValue("169.5");
        await page.setViewportSize({ width, height });
      } else {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x - 60, y, { steps: 10 });
        await page.mouse.up();
        await expect(h).toHaveValue("169.5");
      }
      await hr.press("PageDown");
      await expect(h).toHaveValue("168.5");
      await survey.click("当前体重加 0.1");
      await expect(w).toHaveValue("72.4");
      await wr.press("ArrowLeft");
      await expect(w).toHaveValue("72.3");
      await hr.press("Home");
      await expect(h).toHaveValue("100");
      await expect(
        page.getByRole("button", { name: "身高减 0.1" }),
      ).toBeDisabled();
      await wr.press("End");
      await expect(w).toHaveValue("300");
      await expect(
        page.getByRole("button", { name: "当前体重加 0.1" }),
      ).toBeDisabled();
      await h.fill("");
      await w.fill("");
      await expect(hr).toHaveAttribute("aria-valuetext", "未填写");
      await expect(wr).toHaveAttribute("aria-valuetext", "未填写");
      await survey.click("继续");
      await h.fill("168.55");
      await w.fill("72.3");
      await survey.click("继续");
      await h.fill("168.5");
      await w.fill("29.9");
      await survey.click("继续");
      await w.fill("72.3");
      expect(saves).toBe(0);
      await survey.click("继续");
      const target = page.getByRole("heading", {
        name: "你的目标体重是多少？",
      });
      await expect(target).toBeVisible();
      expect(saves).toBe(1);
      await survey.click("上一步");
      await expect(h).toHaveValue("168.5");
      await expect(w).toHaveValue("72.3");
      await page.reload();
      await expect(target).toBeVisible();
      await survey.click("上一步");
      await expect(hr).toHaveAttribute("aria-valuenow", "168.5");
      await expect(wr).toHaveAttribute("aria-valuenow", "72.3");
    });
  });
}
