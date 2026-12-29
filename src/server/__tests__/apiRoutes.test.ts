import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockQueryRaw } = vi.hoisted(() => ({
  mockQueryRaw: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    $queryRaw: mockQueryRaw,
    room: {
      findUnique: vi.fn(),
    },
  },
}));

import { GET as healthGet } from "@/app/api/health/route";
import { resetHealthRateLimit } from "@/server/healthGuard";
import { POST as createRoomPost } from "@/app/api/rooms/route";
import { GET as roomGet, POST as roomPost } from "@/app/api/rooms/[code]/route";

describe("API route hygiene & health checks", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetHealthRateLimit();
    delete process.env.HEALTH_CHECK_TOKEN;
  });

  it("keeps GET /api/health lightweight without hitting Neon by default", async () => {
    const res = await healthGet(new Request("http://localhost:3000/api/health"));
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(mockQueryRaw).not.toHaveBeenCalled();
    const body = (await res.json()) as { ok: boolean; service: string; uptimeSec: number };
    expect(body.ok).toBe(true);
    expect(body.service).toBe("pact");
    expect(typeof body.uptimeSec).toBe("number");
  });

  it("checks Neon DB on GET /api/health?db=1 and returns 503 on error", async () => {
    mockQueryRaw.mockResolvedValueOnce([{ "?column?": 1 }]);
    const okRes = await healthGet(new Request("http://localhost:3000/api/health?db=1"));
    expect(okRes.status).toBe(200);
    expect(mockQueryRaw).toHaveBeenCalledTimes(1);

    mockQueryRaw.mockRejectedValueOnce(new Error("DB down"));
    const errRes = await healthGet(new Request("http://localhost:3000/api/health?db=1"));
    expect(errRes.status).toBe(503);
    const body = (await errRes.json()) as { ok: boolean; db: string };
    expect(body.ok).toBe(false);
    expect(body.db).toBe("error");
  });

  it("blocks unauthorized GET /api/health?db=1 when HEALTH_CHECK_TOKEN is set and rate-limits", async () => {
    process.env.HEALTH_CHECK_TOKEN = "secret-health-token";
    const denied = await healthGet(new Request("http://localhost:3000/api/health?db=1"));
    expect(denied.status).toBe(403);
    expect(mockQueryRaw).not.toHaveBeenCalled();

    mockQueryRaw.mockResolvedValue([{ "?column?": 1 }]);
    const req = () =>
      healthGet(
        new Request("http://localhost:3000/api/health?db=1", {
          headers: { "x-health-token": "secret-health-token" },
        })
      );
    expect((await req()).status).toBe(200);
    expect((await req()).status).toBe(200);
    expect((await req()).status).toBe(200);
    expect((await req()).status).toBe(429);
    delete process.env.HEALTH_CHECK_TOKEN;
  });

  it("returns 400 on malformed JSON in POST /api/rooms", async () => {
    const res = await createRoomPost(
      new Request("http://localhost:3000/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{not-json",
      })
    );
    expect(res.status).toBe(400);
  });

  it("returns 400 on invalid room code in GET and POST /api/rooms/[code]", async () => {
    const getRes = await roomGet(new Request("http://localhost:3000/api/rooms/12345"), {
      params: Promise.resolve({ code: "12345" }),
    });
    expect(getRes.status).toBe(400);

    const postRes = await roomPost(
      new Request("http://localhost:3000/api/rooms/12345", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nickname: "Игрок" }),
      }),
      { params: Promise.resolve({ code: "12345" }) }
    );
    expect(postRes.status).toBe(400);
  });
});
