import { expect, test, type Page } from "@playwright/test";
import { Survey } from "./survey";

class AccessibilitySurvey extends Survey {
  constructor(
    page: Page,
    readonly width: number,
  ) {
    super(page);
  }
  async audit(name: string, modal = false) {
    const root = modal
      ? this.page.getByRole("dialog")
      : this.page.locator("body");
    const errors = await root.evaluate((scope) => {
      const errors = new Set<string>();
      const doc = document.documentElement;
      if (
        doc.scrollWidth > doc.clientWidth ||
        scope.scrollWidth > scope.clientWidth
      )
        errors.add("overflow " + doc.scrollWidth + "/" + scope.scrollWidth);
      const top = window.scrollY;
      const inner = scope.scrollTop;
      for (const el of scope.querySelectorAll<HTMLElement>(
        "button,input,select,summary,[role=slider]",
      )) {
        if (!el.getClientRects().length) continue;
        const label = (
          el.getAttribute("aria-label") ||
          el.id ||
          el.textContent?.trim() ||
          el.tagName
        ).slice(0, 12);
        el.scrollIntoView({
          block: "center",
          inline: "nearest",
          behavior: "instant",
        });
        const r = el.getBoundingClientRect();
        if (r.left < -0.5 || r.right > innerWidth + 0.5)
          errors.add("clipped " + label);
        if (r.width < 43.99 || r.height < 43.99)
          errors.add(
            label + " " + Math.round(r.width) + "x" + Math.round(r.height),
          );
        if (
          !el.matches(":disabled") &&
          !el.contains(
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
          )
        )
          errors.add("covered " + label);
      }
      scope.scrollTop = inner;
      window.scrollTo(0, top);
      for (const el of scope.querySelectorAll("*")) {
        const style = getComputedStyle(el);
        if (
          style.animationName !== "none" ||
          parseFloat(style.transitionDuration) > 0
        )
          errors.add("motion " + el.tagName);
      }
      return Array.from(errors);
    });
    expect.soft(errors, name).toEqual([]);
    await this.page.screenshot({
      path: "output/mobile-a11y/after/" + this.width + "-" + name + ".png",
      fullPage: !modal,
    });
    if (!modal) {
      await this.page.getByRole("button", { name: "测评说明" }).focus();
      await this.page.keyboard.press("Tab");
    }
    const focused = this.page
      .getByRole(modal ? "dialog" : "main")
      .locator(":focus-visible");
    await expect(focused).toBeInViewport();
    expect(
      await focused.evaluate((el) => {
        // Radio cards and numeric fields draw the focus ring on their wrapper.
        return [el, el.parentElement].some(
          (node) => node && getComputedStyle(node).outlineStyle !== "none",
        );
      }),
      name,
    ).toBe(true);
  }
}

for (const [width, height] of [
  [320, 568],
  [375, 812],
  [390, 844],
  [430, 932],
  [768, 1024],
  [1440, 900],
] as const) {
  test.describe("mobile accessibility " + width, () => {
    test.use({
      viewport: { width, height },
      hasTouch: width <= 768,
      reducedMotion: "reduce",
    });
    test("questionnaire through member report", async ({ page }) => {
      const s = new AccessibilitySurvey(page, width);
      const button = (name: string) => page.getByRole("button", { name });
      const alert = page.getByRole("main").getByRole("alert");
      const dialog = page.getByRole("dialog");
      await page.goto("/");
      await expect(button("减轻体重")).toBeEnabled();
      await button("测评说明").focus();
      await page.keyboard.press("Tab");
      await expect(button("减轻体重")).toBeFocused();
      await s.audit("1-goal");
      await button("测评说明").press("Enter");
      await expect(button("知道了")).toBeFocused();
      await s.audit("info", true);
      await page.keyboard.press("Escape");
      await expect(button("测评说明")).toBeFocused();
      await button("减轻体重").press("Enter");
      await s.fill("年龄", "19");
      await s.click("继续");
      await expect(page.getByLabel("女", { exact: true })).toBeFocused();
      await expect(alert).toHaveCount(2);
      await s.audit("2-profile");
      await page.keyboard.press("Space");
      await s.fill("年龄", "30");
      await s.click("继续");
      await s.fill("身高", "99");
      await s.fill("当前体重", "72");
      await s.click("继续");
      const field = page.getByRole("spinbutton", { name: "身高" });
      await expect(field).toBeFocused();
      await expect(field).toHaveAttribute("aria-invalid", "true");
      await expect(field).toHaveAccessibleDescription(/100–250.*身高/);
      await s.audit("3-body");
      await s.fill("身高", "168");
      await s.click("继续");
      await expect(
        page.getByRole("spinbutton", { name: /目标体重/ }),
      ).toBeVisible();
      await page.reload();
      await expect(page.getByRole("status")).toContainText("已恢复");
      await s.audit("resume");
      await s.fill("目标体重", "52.2");
      await s.click("继续");
      await expect(
        page.getByRole("spinbutton", { name: /目标体重/ }),
      ).toBeFocused();
      await expect(alert).toContainText("BMI");
      await s.audit("4-target");
      await s.fill("目标体重", "68");
      await s.click("继续");
      await s.click("生成报告");
      await expect(page.getByRole("combobox")).toBeFocused();
      await expect(page.getByRole("combobox")).toHaveAccessibleDescription(
        /请选择运动天数/,
      );
      if (width <= 768) await button("周三").tap();
      else await button("周三").press("Space");
      await expect(button("周三")).toHaveAttribute("aria-pressed", "true");
      await expect(alert).toHaveCount(0);
      await s.audit("5-review");
      await s.click("生成报告");
      await expect(page.getByText("免费预览", { exact: true })).toBeVisible();
      await s.audit("free");
      await button("查看完整报告").press("Enter");
      await expect(dialog.getByRole("button", { name: "关闭" })).toBeFocused();
      await expect
        .soft(button("确认模拟支付"))
        .toBeInViewport({ ratio: 1, timeout: 1000 });
      await expect
        .soft(button("暂时跳过"))
        .toBeInViewport({ ratio: 1, timeout: 1000 });
      await s.audit("unlock", true);
      await page.keyboard.press("Shift+Tab");
      await expect(button("暂时跳过")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(button("查看完整报告")).toBeFocused();
      await s.purchase();
      await button("下一周").press("Enter");
      await expect(button("下一周")).toBeFocused();
      await s.audit("member");
    });
  });
}
