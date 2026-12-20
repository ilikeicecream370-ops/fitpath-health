import { PrismaClient } from "@prisma/client";
const globalDb = globalThis as typeof globalThis & { fitpath?: PrismaClient };
export const db = globalDb.fitpath ?? new PrismaClient({ log: [] });
if (process.env.NODE_ENV !== "production") globalDb.fitpath = db;
