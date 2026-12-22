import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { Survey } from "./survey";

async function a4(page: Page, info: TestInfo, name: string) {
  const pdf = await page.pdf({
    path: info.outputPath(name + ".pdf"),
    format: "A4",
    preferCSSPageSize: true,
    displayHeaderFooter: false,
  });
  const raw = pdf.toString("latin1");
  expect(raw.match(/\/Type\s*\/Page\b/g)?.length).toBe(1);
  const size = raw.match(/\/MediaBox\s*\[0 0 ([.\d]+) ([.\d]+)\]/);
  // Chromium rounds CSS millimetres to device pixels before writing PDF points.
  expect(Math.abs(Number(size?.[1]) - (210 * 72) / 25.4)).toBeLessThan(1);
  expect(Math.abs(Number(size?.[2]) - (297 * 72) / 25.4)).toBeLessThan(1);
}

test("free preview prints no member results even with a dialog open", async ({
  page,
}, info) => {
  const s = new Survey(page);
  await s.preview();
  await expect(page.getByRole("button", { name: /打印/ })).toHaveCount(0);
  await s.click("查看完整报告");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("dialog")).toBeHidden();
  const text = await page.locator("body").innerText();
  expect(text).toContain("免费预览");
  expect(text).not.toMatch(
    /kcal|预计达成|阶段里程碑|模拟支付|打印|\d{4}-\d{2}-\d{2}/,
  );
  await a4(page, info, "free");
});

for (const mode of ["lose", "maintain"]) {
  test("A4 " + mode, async ({ page, baseURL }, info) => {
    const s = new Survey(page);
    const maintain = mode === "maintain";
    const external: string[] = [];
    page.on("request", (r) => {
      if (/^https?:/.test(r.url()) && new URL(r.url()).origin !== baseURL)
        external.push(new URL(r.url()).origin);
    });
    await s.begin(maintain);
    await s.finish(maintain);
    const paid = page.waitForResponse((r) => r.url().endsWith("/report"));
    await s.purchase();
    const report = await (await paid).json();
    const print = page.getByRole("button", { name: "打印 / 保存为 PDF" });
    await expect(print).toHaveAccessibleDescription(/系统打印对话框/);
    await page.evaluate(() => {
      window.print = () => {
        document.body.dataset.printed = "yes";
      };
    });
    await print.click();
    await expect(page.locator("body")).toHaveAttribute("data-printed", "yes");
    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 1000 });
      await expect(print).toBeVisible();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
      await page.screenshot({
        path: info.outputPath(mode + "-" + width + ".png"),
        fullPage: true,
      });
    }
    await s.click("换一个运动频率试试");
    await s.click("7 天");
    await expect(page.getByText(/比原报告每天/)).toBeVisible();
    await page.getByText("这些结果如何计算？", { exact: true }).click();
    await a4(page, info, mode);
    await page.emulateMedia({ media: "print" });
    const text = await page.locator("body").innerText();
    expect(text).toContain(report.createdAt.slice(0, 10));
    expect(text).toContain(report.calories + " kcal");
    expect(text).toContain("情景模拟");
    expect(text).not.toMatch(
      /重新测评|关闭模拟|打印|测评说明|会话|系统打印|轻触|2407 kcal|2167 kcal/,
    );
    expect(text).not.toContain(report.reportId);
    await expect(page.locator("button:visible")).toHaveCount(0);
    const curve = page.locator(".paper-chart svg path[stroke='#09644d']");
    await expect(curve).toHaveCount(1);
    expect(
      await curve.evaluate((el) => (el as SVGPathElement).getTotalLength()),
    ).toBeGreaterThan(500);
    expect(external).toEqual([]);
  });
}
