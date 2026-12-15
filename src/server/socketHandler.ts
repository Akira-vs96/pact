import type { Server as SocketIOServer, Socket } from "socket.io";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { cleanupIfFinishedAndEmpty, cleanupRoomImmediately } from "./cleanup";
import { buildPlayerRoomState } from "./stateProjection";
import {
  beginBunkerRevealPhase,
  castBunkerVote,
  revealBunkerCard,
  startBunkerGame,
  useBunkerSpecialCard,
} from "./engines/bunkerEngine";
import {
  advanceMafiaPhase,
  castMafiaVote,
  nominateMafiaPlayer,
  startMafiaGame,
  submitMafiaNightAction,
} from "./engines/mafiaEngine";
import {
  beginEmpireGuessPhase,
  guessEmpireWord,
  startEmpireGame,
  submitEmpireWord,
} from "./engines/empireEngine";

interface SocketMeta {
  roomId: string;
  roomCode: string;
  playerId: string;
}

const socketMetaMap = new Map<string, SocketMeta>();

async function broadcastRoomState(io: SocketIOServer, roomId: string) {
  const sockets = await io.in(roomId).fetchSockets();
  await Promise.all(
    sockets.map(async (s) => {
      const meta = socketMetaMap.get(s.id);
      if (!meta || meta.roomId !== roomId) return;
      const state = await buildPlayerRoomState(roomId, meta.playerId);
      if (state) {
        s.emit("room:state", state);
      }
    })
  );
}

const joinSchema = z.object({
  code: z.string().trim().length(4),
  sessionToken: z.string().min(8).max(64),
});

const settingsSchema = z.object({
  gameTypeCode: z.enum(["BUNKER", "MAFIA", "EMPIRE"]).optional(),
  roundTimerSec: z.number().int().min(20).max(180).optional(),
  mafiaConfig: z.record(z.string(), z.number().int().min(0).max(6)).optional(),
  empireThemeId: z.number().int().nullable().optional(),
  empireCustomTheme: z.string().trim().max(120).nullable().optional(),
});

export function registerSocketHandlers(io: SocketIOServer) {
  io.on("connection", (socket: Socket) => {
    socket.on("room:rejoin", async (rawPayload, ack?: (res: { ok: boolean; error?: string }) => void) => {
      try {
        const parsed = joinSchema.safeParse(rawPayload);
        if (!parsed.success) {
          ack?.({ ok: false, error: "Некорректные данные комнаты." });
          return;
        }
        const code = parsed.data.code.toUpperCase();
        const player = await prisma.sessionPlayer.findFirst({
          where: {
            sessionToken: parsed.data.sessionToken,
            room: { code },
          },
          include: { room: true },
        });

        if (!player) {
          ack?.({ ok: false, error: "Сессия не найдена или комната уже закрыта." });
          return;
        }

        await prisma.sessionPlayer.update({
          where: { id: player.id },
          data: { isConnected: true, lastSeenAt: new Date() },
        });
        await prisma.room.update({
          where: { id: player.roomId },
          data: { lastActivityAt: new Date() },
        });

        socketMetaMap.set(socket.id, {
          roomId: player.roomId,
          roomCode: code,
          playerId: player.id,
        });
        await socket.join(player.roomId);

        ack?.({ ok: true });
        await broadcastRoomState(io, player.roomId);
      } catch (err) {
        console.error("[Socket] room:rejoin error:", err);
        ack?.({ ok: false, error: "Ошибка подключения к комнате." });
      }
    });

    socket.on("room:update-settings", async (rawPayload, ack?: (res: { ok: boolean; error?: string }) => void) => {
      try {
        const meta = socketMetaMap.get(socket.id);
        if (!meta) return;

        const room = await prisma.room.findUnique({ where: { id: meta.roomId } });
        if (!room || room.hostPlayerId !== meta.playerId || room.statusCode !== "LOBBY") {
          ack?.({ ok: false, error: "Настройки может менять только хост в лобби." });
          return;
        }

        const parsed = settingsSchema.safeParse(rawPayload);
        if (!parsed.success) {
          ack?.({ ok: false, error: "Некорректные параметры настроек." });
          return;
        }

        const { gameTypeCode, roundTimerSec, mafiaConfig, empireThemeId, empireCustomTheme } = parsed.data;

        await prisma.$transaction(async (tx) => {
          await tx.room.update({
            where: { id: meta.roomId },
            data: {
              ...(gameTypeCode ? { gameTypeCode } : {}),
              ...(roundTimerSec ? { roundTimerSec } : {}),
              lastActivityAt: new Date(),
            },
          });

          if (mafiaConfig) {
            for (const [roleCode, roleCount] of Object.entries(mafiaConfig)) {
              await tx.roomMafiaConfig.upsert({
                where: { roomId_roleCode: { roomId: meta.roomId, roleCode } },
                update: { roleCount },
                create: { roomId: meta.roomId, roleCode, roleCount },
              });
            }
          }

          if (empireThemeId !== undefined || empireCustomTheme !== undefined) {
            await tx.gameState.upsert({
              where: { roomId: meta.roomId },
              update: {
                ...(empireThemeId !== undefined ? { empireThemeId } : {}),
                ...(empireCustomTheme !== undefined ? { empireCustomTheme } : {}),
              },
              create: {
                roomId: meta.roomId,
                phaseCode: "EMPIRE_SUBMIT",
                empireThemeId: empireThemeId ?? null,
                empireCustomTheme: empireCustomTheme ?? null,
              },
            });
          }
        });

        ack?.({ ok: true });
        await broadcastRoomState(io, meta.roomId);
      } catch (err) {
        console.error("[Socket] update-settings error:", err);
        ack?.({ ok: false, error: "Не удалось сохранить настройки." });
      }
    });

    socket.on("room:start", async (ack?: (res: { ok: boolean; error?: string }) => void) => {
      try {
        const meta = socketMetaMap.get(socket.id);
        if (!meta) return;

        const room = await prisma.room.findUnique({ where: { id: meta.roomId } });
        if (!room || room.hostPlayerId !== meta.playerId) {
          ack?.({ ok: false, error: "Запустить игру может только хост." });
          return;
        }

        if (room.gameTypeCode === "BUNKER") {
          await startBunkerGame(room.id, room.roundTimerSec);
        } else if (room.gameTypeCode === "MAFIA") {
          await startMafiaGame(room.id);
        } else if (room.gameTypeCode === "EMPIRE") {
          await startEmpireGame(room.id);
        }

        ack?.({ ok: true });
        await broadcastRoomState(io, meta.roomId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Не удалось запустить игру.";
        ack?.({ ok: false, error: msg });
      }
    });

    socket.on("room:play-again", async (ack?: (res: { ok: boolean; error?: string }) => void) => {
      try {
        const meta = socketMetaMap.get(socket.id);
        if (!meta) return;

        const room = await prisma.room.findUnique({ where: { id: meta.roomId } });
        if (!room || room.hostPlayerId !== meta.playerId) {
          ack?.({ ok: false, error: "Вернуть в лобби может только хост." });
          return;
        }

        await prisma.$transaction(async (tx) => {
          await tx.bunkerPlayerCard.deleteMany({ where: { roomId: room.id } });
          await tx.mafiaPlayerRole.deleteMany({ where: { roomId: room.id } });
          await tx.mafiaNightAction.deleteMany({ where: { roomId: room.id } });
          await tx.mafiaNomination.deleteMany({ where: { roomId: room.id } });
          await tx.vote.deleteMany({ where: { roomId: room.id } });
          await tx.empireSubmission.deleteMany({ where: { roomId: room.id } });
          await tx.empireAllegiance.deleteMany({ where: { roomId: room.id } });
          await tx.gameState.deleteMany({ where: { roomId: room.id } });
          await tx.sessionPlayer.updateMany({
            where: { roomId: room.id },
            data: { isAlive: true },
          });
          await tx.room.update({
            where: { id: room.id },
            data: { statusCode: "LOBBY", lastActivityAt: new Date() },
          });
        });

        ack?.({ ok: true });
        await broadcastRoomState(io, meta.roomId);
      } catch (err) {
        console.error("[Socket] play-again error:", err);
        ack?.({ ok: false, error: "Не удалось вернуться в лобби." });
      }
    });

    socket.on("room:close", async (ack?: (res: { ok: boolean; error?: string }) => void) => {
      try {
        const meta = socketMetaMap.get(socket.id);
        if (!meta) return;

        const room = await prisma.room.findUnique({ where: { id: meta.roomId } });
        if (!room || room.hostPlayerId !== meta.playerId) {
          ack?.({ ok: false, error: "Закрыть комнату может только хост." });
          return;
        }

        io.to(meta.roomId).emit("room:closed", {
          message: "Хост закрыл комнату. Все данные сессии удалены.",
        });
        await cleanupRoomImmediately(meta.roomId);
        ack?.({ ok: true });
      } catch (err) {
        console.error("[Socket] room:close error:", err);
        ack?.({ ok: false, error: "Ошибка при закрытии комнаты." });
      }
    });

    socket.on("game:action", async (rawPayload, ack?: (res: { ok: boolean; error?: string; note?: string }) => void) => {
      try {
        const meta = socketMetaMap.get(socket.id);
        if (!meta) {
          ack?.({ ok: false, error: "Нет активного подключения к комнате." });
          return;
        }

        const room = await prisma.room.findUnique({ where: { id: meta.roomId } });
        if (!room) {
          ack?.({ ok: false, error: "Комната не найдена." });
          return;
        }

        await prisma.room.update({
          where: { id: room.id },
          data: { lastActivityAt: new Date() },
        });

        const payload = (rawPayload ?? {}) as Record<string, unknown>;
        const action = String(payload.action ?? "");
        let note: string | undefined;

        // BUNKER ACTIONS
        if (action === "bunker:begin-reveal") {
          if (room.hostPlayerId !== meta.playerId) throw new Error("Только хост может начать раунд.");
          await beginBunkerRevealPhase(room.id, room.roundTimerSec);
        } else if (action === "bunker:reveal-card") {
          await revealBunkerCard(
            room.id,
            meta.playerId,
            String(payload.playerCardId ?? ""),
            room.roundTimerSec
          );
        } else if (action === "bunker:use-special") {
          await useBunkerSpecialCard(
            room.id,
            meta.playerId,
            String(payload.playerCardId ?? ""),
            payload.targetPlayerId ? String(payload.targetPlayerId) : undefined
          );
        } else if (action === "bunker:vote") {
          const res = await castBunkerVote(
            room.id,
            meta.playerId,
            String(payload.targetPlayerId ?? ""),
            room.roundTimerSec
          );
          if (res.eliminatedNickname) {
            note = `Изгнан: ${res.eliminatedNickname}`;
          }
        }
        // MAFIA ACTIONS
        else if (action === "mafia:next-phase") {
          if (room.hostPlayerId !== meta.playerId) throw new Error("Только хост может переключать фазу.");
          await advanceMafiaPhase(room.id, room.roundTimerSec);
        } else if (action === "mafia:nominate") {
          await nominateMafiaPlayer(room.id, meta.playerId, String(payload.targetPlayerId ?? ""));
        } else if (action === "mafia:vote") {
          await castMafiaVote(room.id, meta.playerId, String(payload.targetPlayerId ?? ""));
        } else if (action === "mafia:night-action") {
          await submitMafiaNightAction(room.id, meta.playerId, String(payload.targetPlayerId ?? ""));
        }
        // EMPIRE ACTIONS
        else if (action === "empire:submit") {
          await submitEmpireWord(
            room.id,
            meta.playerId,
            String(payload.word ?? ""),
            room.roundTimerSec
          );
        } else if (action === "empire:begin-guess") {
          await beginEmpireGuessPhase(room.id);
        } else if (action === "empire:guess") {
          const res = await guessEmpireWord(
            room.id,
            meta.playerId,
            String(payload.targetPlayerId ?? ""),
            String(payload.word ?? "")
          );
          note = res.message;
        } else {
          throw new Error("Неизвестное игровое действие.");
        }

        ack?.({ ok: true, note });
        await broadcastRoomState(io, room.id);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Ошибка выполнения действия.";
        ack?.({ ok: false, error: msg });
      }
    });

    socket.on("disconnect", async () => {
      const meta = socketMetaMap.get(socket.id);
      if (!meta) return;
      socketMetaMap.delete(socket.id);

      try {
        await prisma.sessionPlayer.updateMany({
          where: { id: meta.playerId },
          data: { isConnected: false, lastSeenAt: new Date() },
        });
        const purged = await cleanupIfFinishedAndEmpty(meta.roomId);
        if (!purged) {
          await broadcastRoomState(io, meta.roomId);
        }
      } catch (err) {
        console.error("[Socket] disconnect cleanup error:", err);
      }
    });
  });
}
