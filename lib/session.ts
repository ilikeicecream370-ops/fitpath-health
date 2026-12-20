import { randomBytes, createHash } from "node:crypto";
import { db } from "./db";
import { Problem } from "./errors";

export const digest = (s: string) =>
  createHash("sha256").update(s).digest("hex");
const ttl = 7 * 86400;
export const cookieName = "fitpath";
async function lookup(token?: string) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
  return db.session.findFirst({
    where: {
      digest: digest(token),
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: { userId: true },
  });
}
export async function identify(token?: string): Promise<string> {
  const session = await lookup(token);
  if (!session)
    throw new Problem(401, "SESSION_EXPIRED", "会话已失效，请刷新后重新开始");
  return session.userId;
}
export async function openSession(token?: string) {
  if (await lookup(token)) return null;
  const secret = randomBytes(32).toString("hex");
  await db.user.create({
    data: {
      subscription: { create: {} },
      sessions: {
        create: {
          digest: digest(secret),
          expiresAt: new Date(Date.now() + ttl * 1000),
        },
      },
    },
  });
  return secret;
}
export function cookie(secret: string, https: boolean) {
  const secure = https || process.env.COOKIE_SECURE !== "false";
  return (
    cookieName +
    "=" +
    secret +
    "; Path=/; HttpOnly; SameSite=Lax; Max-Age=" +
    ttl +
    (secure ? "; Secure" : "")
  );
}
