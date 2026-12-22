import { expect, test } from "@playwright/test";
import { Survey } from "./survey";

for (const width of [390, 1440]) {
  test(
    "observes only rendered funnel milestones at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const survey = new Survey(page);
      const events: unknown[] = [];
      page.on("request", (req) => {
        if (req.url().endsWith("/funnel")) events.push(req.postDataJSON());
      });
      async function observed(kind: string, action: () => Promise<unknown>) {
        const response = page.waitForResponse(
          (r) =>
            r.url().endsWith("/funnel") &&
            r.request().postDataJSON().kind === kind,
        );
        await action();
        expect((await response).status()).toBe(200);
      }
      await survey.begin();
      expect(events).toEqual([]);
      await observed("restored", () => page.reload());
      await observed("preview", () => survey.finish());
      await observed("opened", () => survey.click("查看完整报告"));
      await page.screenshot({ path: "output/funnel-" + width + ".png" });
      await observed("closed", () => survey.click("暂时跳过"));
      await observed("opened", () => survey.click("查看完整报告"));
      await observed("closed", () => survey.click("确认模拟支付"));
      await expect(page.getByText("完整报告", { exact: true })).toBeVisible();
      expect(events).toEqual(
        ["restored", "preview", "opened", "closed", "opened", "closed"].map(
          (kind) => ({ kind }),
        ),
      );
    },
  );
}
test("failed telemetry requests never block the survey or payment", async ({
  page,
}) => {
  await page.route("**/funnel", (route) => route.abort());
  const survey = new Survey(page);
  await survey.begin();
  await page.reload();
  await survey.finish();
  await survey.purchase();
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});
