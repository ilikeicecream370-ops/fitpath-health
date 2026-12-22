import { test, expect, type Page } from "@playwright/test";
import { Survey } from "./survey";

async function ready(page: Page) {
  const s = new Survey(page);
  await s.begin(true);
  await s.click("周二");
  return s;
}
for (const width of [375, 1440]) {
  test("request stages " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({
      reducedMotion: width === 375 ? "reduce" : "no-preference",
    });
    await ready(page);
    const calls: string[] = [];
    const steps = ["steps/5", "submit", "report"];
    const labels = ["正在保存运动习惯", "正在生成报告", "正在读取报告"];
    const release: (() => void)[] = [];
    for (const path of steps) {
      const gate = new Promise<void>((resolve) => release.push(resolve));
      await page.route("**/" + path, async (route) => {
        calls.push(path);
        await gate;
        await route.continue();
      });
    }
    try {
      await page.getByRole("button", { name: "生成报告" }).evaluate((b) => {
        if (b instanceof HTMLButtonElement) {
          b.click();
          b.click();
        }
      });
      for (const [i, label] of labels.entries()) {
        await expect(page.getByRole("heading", { name: label })).toBeVisible();
        await expect(
          page.locator('main [aria-live="polite"][aria-atomic="true"]'),
        ).toHaveText(label);
        await expect(page.getByText("已完成", { exact: true })).toHaveCount(i);
        await expect(page.locator('[aria-current="step"]')).toHaveCount(1);
        await expect.poll(() => calls.length).toBe(i + 1);
        if (i === 1) {
          if (width === 375) {
            await expect(page.locator(".arrival-marker")).toHaveCSS(
              "animation-name",
              "none",
            );
            await expect(page.locator(".arrival-marker")).toHaveCSS(
              "transition-duration",
              "0s",
            );
          }
          await page.screenshot({
            path: info.outputPath("arrival.png"),
            fullPage: true,
            animations: "disabled",
          });
        }
        release[i]?.();
      }
      await expect(page.getByText("免费预览", { exact: true })).toBeVisible();
      expect(calls).toEqual(steps);
    } finally {
      release.forEach((fn) => fn());
    }
  });
}
test("lost habits response retries the same input and key", async ({
  page,
}) => {
  const s = await ready(page);
  const writes: unknown[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/steps/5")) writes.push(r.postDataJSON());
  });
  await page.route(
    "**/steps/5",
    async (r) => {
      await r.fetch();
      await r.abort();
    },
    { times: 1 },
  );
  await s.click("生成报告");
  await expect(page.getByText(/已保留每周运动 1 天/)).toBeVisible();
  await s.click("重试保存运动习惯");
  await expect(page.getByText("免费预览", { exact: true })).toBeVisible();
  expect(writes).toHaveLength(2);
  expect(writes[0]).toEqual(writes[1]);
});
test("retry reading after submission, reload and payment", async ({
  page,
}, info) => {
  const s = await ready(page);
  const calls: string[] = [];
  page.on("request", (r) => {
    if (/\/(steps\/5|submit|pay)$/.test(r.url()))
      calls.push(r.url().split("/").pop()!);
  });
  for (const action of ["生成报告", "刷新", "确认模拟支付"]) {
    await page.route("**/report", (r) => r.abort(), { times: 1 });
    if (action === "刷新") await page.reload();
    else {
      if (action === "确认模拟支付") await s.click("查看完整报告");
      await s.click(action);
    }
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "连接失败",
    );
    if (action === "生成报告")
      await page.screenshot({
        path: info.outputPath("retry.png"),
        fullPage: true,
      });
    await s.click("重试读取报告");
    await expect(
      page.getByText(action === "确认模拟支付" ? "完整报告" : "免费预览", {
        exact: true,
      }),
    ).toBeVisible();
  }
  expect(calls).toEqual(["5", "submit", "pay"]);
});
