import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

const DB_CHECK_WINDOW_MS = 60_000;
const DB_CHECK_MAX_PER_WINDOW = 3;
let dbCheckTimestamps: number[] = [];

export function _resetHealthRateLimitForTests() {
  dbCheckTimestamps = [];
}

function isAuthorizedDbCheck(req: Request): boolean {
  const requiredToken =
    process.env.HEALTH_CHECK_TOKEN ||
    (process.env.NODE_ENV === "production" ? process.env.CLOUDFLARE_CHAT_SECRET : "");
  if (!requiredToken) {
    return true;
  }
  const provided = req.headers.get("x-health-token") ?? "";
  const a = Buffer.from(provided);
  const b = Buffer.from(requiredToken);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const checkDb = url.searchParams.get("db") === "1";

  if (!checkDb) {
    return NextResponse.json(
      {
        ok: true,
        service: "pact",
        uptimeSec: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!isAuthorizedDbCheck(req)) {
    return NextResponse.json(
      { ok: false, error: "Forbidden" },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  const now = Date.now();
  dbCheckTimestamps = dbCheckTimestamps.filter((t) => now - t < DB_CHECK_WINDOW_MS);
  if (dbCheckTimestamps.length >= DB_CHECK_MAX_PER_WINDOW) {
    return NextResponse.json(
      { ok: false, error: "Too many DB health checks" },
      { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } }
    );
  }
  dbCheckTimestamps.push(now);

  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json(
      { ok: true, service: "pact", db: "connected", timestamp: new Date().toISOString() },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { ok: false, service: "pact", db: "error", timestamp: new Date().toISOString() },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
