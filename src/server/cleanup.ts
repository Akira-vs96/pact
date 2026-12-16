import cron from "node-cron";
import { prisma } from "@/lib/prisma";
import { purgeRoomChatInCloudflare } from "./chatService";

const INACTIVITY_MS = 3 * 60 * 60 * 1000; // 3 hours

/**
 * Pure helper to build the expiration filter for TTL cleanup.
 */
export function buildExpiredRoomsWhere(now: Date = new Date()) {
  const inactivityCutoff = new Date(now.getTime() - INACTIVITY_MS);
  return {
    OR: [
      { expiresAt: { lt: now } },
      { lastActivityAt: { lt: inactivityCutoff } },
    ],
  };
}

/**
 * Tier 1: Immediate transactional deletion of a room and all cascaded child tables.
 */
export async function cleanupRoomImmediately(roomId: string): Promise<boolean> {
  try {
    const deletedCode = await prisma.$transaction(async (tx) => {
      const existing = await tx.room.findUnique({
        where: { id: roomId },
        select: { id: true, code: true },
      });
      if (!existing) return null;
      await tx.room.delete({ where: { id: roomId } });
      return existing.code;
    });
    if (deletedCode) {
      console.log(`[Cleanup] Immediately deleted room ${roomId} (${deletedCode}) and cascaded records.`);
      void purgeRoomChatInCloudflare(deletedCode);
      return true;
    }
    return false;
  } catch (err) {
    console.error(`[Cleanup] Failed immediate delete for room ${roomId}:`, err);
    return false;
  }
}

/**
 * Tier 1b: If a room is FINISHED and no connected players remain, purge it immediately.
 */
export async function cleanupIfFinishedAndEmpty(roomId: string): Promise<boolean> {
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    select: {
      id: true,
      statusCode: true,
      players: {
        where: { isConnected: true },
        select: { id: true },
      },
    },
  });

  if (room && room.statusCode === "FINISHED" && room.players.length === 0) {
    return cleanupRoomImmediately(room.id);
  }
  return false;
}

/**
 * Tier 2: Scheduled TTL + inactivity purge.
 */
export async function cleanupExpiredRooms(now: Date = new Date()): Promise<number> {
  try {
    const where = buildExpiredRoomsWhere(now);
    const expiredRooms = await prisma.room.findMany({
      where,
      select: { code: true },
    });
    if (expiredRooms.length === 0) return 0;

    const res = await prisma.room.deleteMany({ where });
    if (res.count > 0) {
      console.log(`[Cleanup] Purged ${res.count} expired/inactive room(s).`);
      void Promise.allSettled(
        expiredRooms.map((r) => purgeRoomChatInCloudflare(r.code))
      );
    }
    return res.count;
  } catch (err) {
    console.error("[Cleanup] Error during scheduled TTL purge:", err);
    return 0;
  }
}

let schedulerStarted = false;

export function startCleanupScheduler() {
  if (schedulerStarted) return;
  schedulerStarted = true;

  // Run every 30 minutes
  cron.schedule("*/30 * * * *", () => {
    void cleanupExpiredRooms();
  });

  console.log("[Cleanup] 30-minute TTL scheduler initialized.");
}
