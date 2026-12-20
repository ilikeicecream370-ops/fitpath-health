import { db } from "../../lib/db";
import { openSession, identify } from "../../lib/session";
const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
if (url.hostname !== "127.0.0.1" || url.pathname !== "/fitpath_test")
  throw new Error("Isolated test DB required");
export { db };
export async function user() {
  const token = await openSession();
  if (!token) throw new Error("Expected fresh session");
  return { token, id: await identify(token) };
}
