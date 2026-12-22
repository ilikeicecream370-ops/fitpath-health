import { test, expect, type Page } from "@playwright/test";
import { Survey } from "./survey";

async function review(page: Page) {
  const s = new Survey(page);
  await s.begin();
  await s.fill("目标体重", "68");
  await s.click("继续");
  await s.click("周三");
  return s;
}

for (const width of [375, 1440]) {
  test("review and revise " + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 960 });
    const s = await review(page);
    const card = page.getByRole("region", { name: "提交前摘要" });
    await expect(card.getByRole("button")).toHaveCount(4);
    await expect(card).toContainText("72 kg → 68 kg");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    await page.screenshot({
      path: info.outputPath("review.png"),
      fullPage: true,
      animations: "disabled",
    });
    const writes: number[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/steps/")) writes.push(r.postDataJSON().version);
    });
    await s.click("修改个人资料");
    await s.fill("年龄", "40");
    await s.click("取消修改");
    await expect(card).toContainText("女 · 30 岁");
    expect(writes).toEqual([]);
    await s.click("修改个人资料");
    await s.fill("年龄", "35");
    await page.getByRole("button", { name: "保存修改" }).evaluate((button) => {
      if (button instanceof HTMLButtonElement) {
        button.click();
        button.click();
      }
    });
    await expect(card).toContainText("女 · 35 岁");
    expect(writes).toEqual([4]);
    await s.click("修改目标体重");
    await s.fill("目标体重", "69");
    await s.click("保存修改");
    await expect(card).toContainText("72 kg → 69 kg");
    await s.click("修改身体数据");
    await s.fill("当前体重", "67");
    await s.click("保存修改");
    await expect(
      page.getByRole("spinbutton", { name: /目标体重/ }),
    ).toHaveValue("");
    await expect(card).toHaveCount(0);
    await s.fill("目标体重", "69");
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "低于当前",
    );
    await s.fill("目标体重", "64");
    await s.click("继续");
    await expect(card).toContainText("67 kg → 64 kg");
    await expect(
      page.getByRole("button", { name: "周三", pressed: true }),
    ).toBeVisible();
    expect(writes).toEqual([4, 5, 6, 7]);
    await s.click("生成报告");
    await expect(page.getByText("免费预览", { exact: true })).toBeVisible();
  });
}

test("retry a lost edit and reconcile cancellation", async ({ page }) => {
  const s = await review(page);
  const card = page.getByRole("region", { name: "提交前摘要" });
  for (const retry of [true, false]) {
    await s.click("修改个人资料");
    const age = retry ? "32" : "33";
    await s.fill("年龄", age);
    await page.route(
      "**/steps/2",
      async (route) => {
        await route.fetch();
        await route.abort();
      },
      { times: 1 },
    );
    await s.click("保存修改");
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "连接失败",
    );
    await expect(card).toHaveCount(0);
    await s.click(retry ? "保存修改" : "取消修改");
    await expect(card).toContainText(age + " 岁");
  }
});

test("goal change reconfirms maintenance and loss targets", async ({
  page,
}) => {
  const s = await review(page);
  const goal = page.getByRole("button", { name: "修改目标", exact: true });
  await goal.click();
  await s.click("取消修改");
  await goal.click();
  await s.click("保持体重");
  await expect(page.getByText(/保持目标为当前体重 72/)).toBeVisible();
  await s.click("继续");
  await expect(page.getByText("72 kg → 72 kg")).toBeVisible();
  await s.click("修改目标体重");
  await s.fill("当前体重", "73");
  await s.click("保存修改");
  await expect(page.getByText("73 kg → 73 kg")).toBeVisible();
  await goal.click();
  await s.click("减轻体重");
  await expect(page.getByRole("spinbutton", { name: /目标体重/ })).toHaveValue(
    "",
  );
  await s.fill("目标体重", "65");
  await s.click("继续");
  await expect(page.getByText("73 kg → 65 kg")).toBeVisible();
  await expect(page.getByRole("combobox")).toHaveValue("1");
});
