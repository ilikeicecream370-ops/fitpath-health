import { expect, it } from "vitest";
import { user, db } from "./helper";
import { identify, openSession, cookie, digest } from "../../lib/session";
it("only saves a digest and starts free", async () => {
  const a = await user();
  expect(
    await db.session.findUnique({ where: { digest: a.token } }),
  ).toBeNull();
  expect(
    await db.subscription.findUnique({ where: { userId: a.id } }),
  ).toMatchObject({ status: "free" });
  expect(await openSession(a.token)).toBeNull();
});
it("isolates sessions", async () =>
  expect((await user()).id).not.toBe((await user()).id));
it("rejects expired tokens", async () => {
  const a = await user();
  await db.session.update({
    where: { digest: digest(a.token) },
    data: { expiresAt: new Date(0) },
  });
  await expect(identify(a.token)).rejects.toMatchObject({ status: 401 });
  expect(await openSession(a.token)).not.toBe(a.token);
});
it("rejects revoked tokens", async () => {
  const a = await user();
  await db.session.update({
    where: { digest: digest(a.token) },
    data: { revokedAt: new Date() },
  });
  await expect(identify(a.token)).rejects.toMatchObject({ status: 401 });
});
it.each([undefined, "abc", "0".repeat(64)])("invalid session %s", async (t) => {
  await expect(identify(t)).rejects.toMatchObject({ status: 401 });
});
it("protects https cookie", () =>
  expect(cookie("x", true)).toContain(
    "HttpOnly; SameSite=Lax; Max-Age=604800; Secure",
  ));
