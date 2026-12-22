import { expect, test } from "@playwright/test";

for (const [width, height, goal] of [
  [375, 812, "lose"],
  [1440, 900, "maintain"],
] as const) {
  test(`goal selection and save retry at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const lose = page.getByRole("button", {
      name: /减轻体重.*完整报告可看每周体重趋势/,
    });
    const maintain = page.getByRole("button", {
      name: /保持体重.*完整报告可看目标体重水平线/,
    });
    for (const item of [
      page.getByRole("heading", { name: "你希望体重怎么变化？" }),
      page.getByText("五步后免费预览 BMI。模拟支付不扣款。"),
      lose,
      maintain,
      page.getByText(/自动保存/),
      page.getByText(/请使用虚构数据/),
    ]) {
      await expect(item).toBeInViewport({ ratio: 1 });
    }
    await page.screenshot({ path: info.outputPath("home.png") });
    await page.getByRole("button", { name: "测评说明" }).focus();
    for (const button of [lose, maintain]) {
      await page.keyboard.press("Tab");
      await expect(button).toBeFocused();
      await expect(button).toHaveCSS("outline-style", "solid");
    }
    if (goal === "lose") await page.keyboard.press("Shift+Tab");
    const chosen = goal === "lose" ? lose : maintain;
    await expect(chosen).toBeFocused();
    await page.screenshot({ path: info.outputPath("focus.png") });

    let release!: () => void;
    const pending = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(
      "**/steps/1",
      async (route) => {
        await pending;
        await route.abort();
      },
      { times: 1 },
    );
    try {
      await page.keyboard.press(goal === "lose" ? "Enter" : "Space");
      await expect(lose).toBeDisabled();
      await expect(maintain).toBeDisabled();
      await expect(page.getByText("正在保存…")).toBeVisible();
    } finally {
      release();
    }
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "连接失败",
    );
    await expect(lose).toBeEnabled();
    await expect(maintain).toBeEnabled();
    await chosen.click();
    await expect(page.getByText("个人信息", { exact: true })).toBeVisible();
    const current = await page.request.get("/assessments/current");
    expect(await current.json()).toMatchObject({
      answers: { goal },
      version: 1,
      next: 2,
    });
  });
}
