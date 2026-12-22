import { test, expect } from "@playwright/test";
import { Survey } from "./survey";

test.use({ hasTouch: true, viewport: { width: 375, height: 812 } });
for (const [name, weight, target, weeks, finalDrop] of [
  ["standard", 72, 68, 16, 0.25],
  ["short", 72, 71.9, 1, 0.1],
  ["partial", 72, 71.7, 2, 0.05],
  ["long", 300, 30, 1080, 0.25],
  ["stable", 72, 72, 1, 0],
] as const) {
  test("member trend " + name, async ({ page }, info) => {
    const survey = new Survey(page);
    const stable = name === "stable";
    await survey.body(stable);
    if (name === "long") {
      await survey.fill("身高", "120");
      await survey.fill("当前体重", String(weight));
    }
    await survey.click("继续");
    if (!stable) {
      await survey.fill("目标体重", String(target));
      await survey.click("继续");
    }
    await survey.finish(true);
    const trail = page.getByRole("region", { name: "阶段里程碑" });
    await expect(trail).toHaveCount(0);
    await expect(page.getByRole("main")).not.toContainText(/\d{4}-\d{2}-\d{2}/);
    await expect(page.locator("time")).toHaveCount(0);
    const response = page.waitForResponse((r) => r.url().endsWith("/report"));
    await survey.purchase();
    const report = await (await response).json();
    expect(report.access).toBe("active");
    expect(report.curve).toHaveLength(weeks + 1);
    await expect(trail).toContainText("情景模拟");
    const nodes = trail.getByRole("listitem");
    const indices = {
      standard: [0, 4, 8, 12, 16],
      short: [0, 1],
      partial: [0, 1, 2],
      stable: [0],
      long: [0, 270, 540, 810, 1080],
    }[name];
    await expect(nodes).toHaveCount(indices.length);
    await expect(nodes.first()).toContainText("起点");
    for (const [i, index] of indices.entries()) {
      const point = report.curve[index];
      const node = nodes.nth(i);
      await expect(node).toContainText("第 " + point.week + " 周");
      await expect(node.locator("strong")).toHaveText(point.kg + " kg");
      await expect(node.locator("time")).toHaveText(point.date);
    }
    if (name === "standard")
      await expect(nodes).toContainText(["起点", "25%", "50%", "75%", "目标"]);
    if (stable) await expect(trail).toContainText("维持目标");
    if (!stable) {
      await expect(nodes.last()).toContainText("目标");
      await expect(
        page
          .getByRole("definition")
          .getByText(report.targetDate, { exact: true }),
      ).toBeVisible();
      await expect(
        page.getByText(new RegExp("最后一周减少 " + finalDrop + " kg")),
      ).toBeVisible();
    }
    const chart = page.getByRole("img", { name: /水平线|每周体重趋势/ });
    const selected = page.getByLabel("所选周数据");
    const next = page.getByRole("button", { name: "下一周" });
    const prev = page.getByRole("button", { name: "上一周" });
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 });
      const svg = chart.locator("svg");
      await expect
        .poll(() => svg.evaluate((el) => el.clientWidth))
        .toBe(await chart.evaluate((el) => el.clientWidth));
      const vertical = svg.locator("text").filter({ hasText: /^[0-9.]+$/ });
      await expect(vertical).toHaveCount(stable ? 1 : 3);
      expect(await vertical.allTextContents()).toEqual(
        expect.arrayContaining([String(weight), String(target)]),
      );
      const labels = svg.locator("text").filter({ hasText: /周$/ });
      await expect(labels).toHaveCount(Math.min(4, weeks + 1));
      await expect(labels.last()).toHaveText(weeks + "周");
      const bounds = await labels.evaluateAll((nodes) =>
        nodes.map((n) => n.getBoundingClientRect().toJSON()),
      );
      for (let i = 1; i < bounds.length; i++)
        expect(bounds[i].left).toBeGreaterThan(bounds[i - 1].right);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      if (stable) expect((await chart.boundingBox())!.height).toBeLessThan(100);
      await chart.scrollIntoViewIfNeeded();
      const box = (await chart.boundingBox())!;
      await page.touchscreen.tap(
        box.x + box.width - 12,
        box.y + box.height / 2,
      );
      await expect(selected).toContainText("第 " + weeks + " 周");
      await expect(selected).toContainText(report.curve[weeks].date);
      await expect(selected).toContainText(target + " kg");
      await expect(next).toBeDisabled();
      await prev.tap();
      await expect(selected).toContainText(report.curve[weeks - 1].kg + " kg");
      await next.tap();
      await expect(selected).toContainText("第 " + weeks + " 周");
      if (name === "long") {
        expect(report.targetDate.slice(0, 4)).not.toEqual(
          report.curve[0].date.slice(0, 4),
        );
        await chart.tap({ position: { x: Math.floor(box.width / 2), y: 40 } });
        await expect(selected).not.toContainText("第 1080 周");
        const week = Number(
          (await selected.innerText()).match(/第 (\d+)/)?.[1],
        );
        expect(week).toBeGreaterThan(400);
        await expect(selected).toContainText(report.curve[week].date);
        await expect(selected).toContainText(report.curve[week].kg + " kg");
      }
      await page.screenshot({
        path: info.outputPath(name + "-" + width + ".png"),
        fullPage: true,
      });
    }
    await survey.click("重新测评");
    await expect(page.getByRole("button", { name: /减轻体重/ })).toBeVisible();
  });
}
