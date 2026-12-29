import { timingSafeEqual } from "node:crypto";

const DB_CHECK_WINDOW_MS = 60_000;
const DB_CHECK_MAX_PER_WINDOW = 3;
let dbCheckTimestamps: number[] = [];

export function resetHealthRateLimit(): void {
  dbCheckTimestamps = [];
}

export function isAuthorizedDbCheck(req: Request): boolean {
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

export function allowDbHealthCheck(now = Date.now()): boolean {
  dbCheckTimestamps = dbCheckTimestamps.filter((t) => now - t < DB_CHECK_WINDOW_MS);
  if (dbCheckTimestamps.length >= DB_CHECK_MAX_PER_WINDOW) {
    return false;
  }
  dbCheckTimestamps.push(now);
  return true;
}
