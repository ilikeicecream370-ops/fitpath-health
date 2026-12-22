import { test, expect } from "@playwright/test";
import { Survey } from "./survey";

for (const width of [375, 1440]) {
  test("maintenance recovery " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const s = new Survey(page);
    await s.body(true);
    await expect(page.getByText(/保持目标为当前体重 72 kg/)).toBeVisible();
    await page.screenshot({
      path: info.outputPath("body.png"),
      fullPage: true,
    });
    const writes: {
      version: number;
      requestId: string;
      answers: { target?: number };
    }[] = [];
    await page.route(/steps\/[34]$/, async (route) => {
      writes.push(route.request().postDataJSON());
      if (writes.length === 2) {
        if (width === 375) await route.fetch();
        return route.abort();
      }
      await route.continue();
    });
    await s.click("继续");
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "连接失败",
    );
    await page.screenshot({
      path: info.outputPath("retry.png"),
      fullPage: true,
    });
    expect(writes.map((w) => w.version)).toEqual([2, 3]);
    expect(writes[1]?.answers).toEqual({ target: 72 });
    expect(writes[0]?.requestId).not.toBe(writes[1]?.requestId);
    if (width === 375) await s.click("重试保存目标");
    else await page.reload();
    await expect(page.getByRole("combobox", { name: "按天数" })).toBeVisible();
    expect(writes.map((w) => w.version)).toEqual([2, 3, 3]);
    if (width === 375) expect(writes[1]).toEqual(writes[2]);
    await s.click("上一步");
    await s.fill("当前体重", "75.5");
    await expect(page.getByText(/保持目标为当前体重 75.5 kg/)).toBeVisible();
    await s.click("继续");
    await expect(page.getByText(/75.5 kg → 75.5 kg/)).toBeVisible();
    expect(writes.map((w) => w.version)).toEqual([2, 3, 3, 4, 5]);
    for (let i = 0; i < 3; i++) await s.click("上一步");
    await s.click("减轻体重");
    await s.click("继续");
    await s.click("继续");
    await expect(
      page.getByRole("spinbutton", { name: /目标体重/ }),
    ).toHaveValue("");
  });
}

test("edit after lost target response and switch back to maintenance", async ({
  page,
}) => {
  const s = new Survey(page);
  await s.body(true);
  await page.route(
    "**/steps/4",
    async (route) => {
      await route.fetch();
      await route.abort();
    },
    { times: 1 },
  );
  await s.click("继续");
  await s.click("修改身体数据");
  await s.fill("当前体重", "73");
  await s.click("继续");
  await expect(page.getByText(/73 kg → 73 kg/)).toBeVisible();
  for (let i = 0; i < 3; i++) await s.click("上一步");
  await s.click("减轻体重");
  await s.click("继续");
  await s.click("继续");
  await s.fill("目标体重", "68");
  await s.click("继续");
  await expect(page.getByText(/73 kg → 68 kg/)).toBeVisible();
  for (let i = 0; i < 4; i++) await s.click("上一步");
  await s.click("保持体重");
  await s.click("继续");
  await s.click("继续");
  await expect(page.getByText(/73 kg → 73 kg/)).toBeVisible();
});
