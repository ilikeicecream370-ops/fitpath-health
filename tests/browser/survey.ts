import { expect, type Page } from "@playwright/test";
export class Survey {
  constructor(readonly page: Page) {}
  click(name: string) {
    return this.page.getByRole("button", { name }).click();
  }
  async body(maintain = false) {
    await this.page.goto("/");
    await this.click(maintain ? "保持体重" : "减轻体重");
    await this.page.getByLabel("女", { exact: true }).check();
    await this.fill("年龄", "30");
    await this.click("继续");
    await this.fill("身高", "168");
    await this.fill("当前体重", "72");
  }
  async begin(maintain = false) {
    await this.body(maintain);
    if (maintain)
      await expect(
        this.page.getByText(/保持目标为当前体重 72 kg/),
      ).toBeVisible();
    await this.click("继续");
    await expect(
      this.page.getByRole("heading", {
        name: maintain ? "每周有几天会运动？" : "你的目标体重是多少？",
      }),
    ).toBeVisible();
  }
  fill(field: string, value: string) {
    return this.page
      .getByRole("spinbutton", { name: new RegExp(field) })
      .fill(value);
  }
  async finish(maintain = false) {
    if (!maintain) {
      await this.fill("目标体重", "68");
      await this.click("继续");
    }
    await this.page.getByRole("combobox", { name: "按天数" }).selectOption("3");
    await this.click("生成报告");
    await expect(
      this.page.getByText("免费预览", { exact: true }),
    ).toBeVisible();
  }
  async preview() {
    await this.begin();
    await this.finish();
  }
  async purchase() {
    await this.click("查看完整报告");
    await this.click("确认模拟支付");
    await expect(
      this.page.getByText("完整报告", { exact: true }),
    ).toBeVisible();
  }
}
