import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { allowDbHealthCheck, isAuthorizedDbCheck } from "@/server/healthGuard";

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

  if (!allowDbHealthCheck()) {
    return NextResponse.json(
      { ok: false, error: "Too many DB health checks" },
      { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "60" } }
    );
  }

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
