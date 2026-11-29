import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

/**
 * GET /api/health — for an uptime monitor (UptimeRobot, Better Stack, Hostinger's own):
 * 200 { ok: true } when the app answers and the database responds, 503 otherwise.
 * Says nothing about the data, so it is safe to leave public.
 */
export async function GET() {
  const started = Date.now();
  let database = false;
  try {
    await Promise.race([prisma.$queryRaw`SELECT 1`, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 5000))]);
    database = true;
  } catch {
    database = false;
  }
  return NextResponse.json(
    { ok: database, database: database ? "up" : "down", ms: Date.now() - started },
    { status: database ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
