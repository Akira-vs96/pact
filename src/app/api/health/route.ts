import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, service: "pact", db: "connected" });
  } catch {
    return NextResponse.json({ ok: false, service: "pact", db: "error" }, { status: 500 });
  }
}
