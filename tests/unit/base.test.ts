import { expect, it } from "vitest";
import config from "../../next.config";
it("does not allow the app to be framed", async () => {
  const groups = await config.headers?.();
  expect(groups?.[0]?.headers).toContainEqual({
    key: "X-Frame-Options",
    value: "DENY",
  });
});
