import { expect, test } from "@playwright/test";
import { Survey } from "./survey";

for (const [width, height, sex] of [
  [375, 812, "female"],
  [1440, 900, "male"],
] as const) {
  test(
    "profile choices and restoration at " + width,
    async ({ page }, info) => {
      await page.setViewportSize({ width, height });
      const survey = new Survey(page);
      await page.goto("/");
      await survey.click("减轻体重");
      const group = page.getByRole("group", { name: "性别" });
      const female = group.getByRole("radio", { name: "女", exact: true });
      const male = group.getByRole("radio", { name: "男", exact: true });
      await expect(female).toBeInViewport({ ratio: 1 });
      await expect(male).toBeInViewport({ ratio: 1 });
      await expect(group.getByRole("radio", { checked: true })).toHaveCount(0);
      await page.screenshot({ path: info.outputPath("empty.png") });
      await survey.fill("年龄", "30");
      await survey.click("继续");
      const error = page.getByText("请选择性别", { exact: true });
      await expect(error).toBeVisible();
      await expect(female).toBeFocused();
      await expect(group.getByRole("radio", { checked: true })).toHaveCount(0);
      await page.keyboard.press("ArrowRight");
      await expect(male).toBeChecked();
      await expect(male).toBeFocused();
      await expect(error).toHaveCount(0);
      await page.keyboard.press("ArrowLeft");
      await expect(female).toBeChecked();
      await group.getByText("男", { exact: true }).click();
      await expect(male).toBeChecked();
      if (sex === "female")
        await group.getByText("女", { exact: true }).click();
      const selected = sex === "female" ? female : male;
      await expect(selected).toBeChecked();
      await page.screenshot({ path: info.outputPath("selected.png") });
      await survey.click("继续");
      const body = page.getByRole("heading", { name: "你现在的身高和体重？" });
      await expect(body).toBeVisible();
      const current = await page.request.get("/assessments/current");
      expect(await current.json()).toMatchObject({
        next: 3,
        version: 2,
        answers: { sex, age: 30 },
      });
      await survey.click("上一步");
      await expect(selected).toBeChecked();
      await page.reload();
      await expect(body).toBeVisible();
      await survey.click("上一步");
      await expect(selected).toBeChecked();
      await expect(page.getByRole("spinbutton", { name: /年龄/ })).toHaveValue(
        "30",
      );
    },
  );
}
