import { randomBytes } from "node:crypto";
import type { Server as SocketIOServer, Socket } from "socket.io";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { cleanupIfFinishedAndEmpty, cleanupRoomImmediately } from "./cleanup";
import { buildPlayerRoomState } from "./stateProjection";
import {
  beginBunkerRevealPhase,
  BUNKER_VOTE_DURATION_SEC,
  castBunkerVote,
  resolveBunkerVote,
  revealBunkerCard,
  startBunkerGame,
  useBunkerSpecialCard,
} from "./engines/bunkerEngine";
import {
  advanceMafiaPhase,
  castMafiaVote,
  MAFIA_VOTE_DURATION_SEC,
  nominateMafiaPlayer,
  resolveMafiaDayVote,
  resolveMafiaNightNextPassViewerId,
  startMafiaGame,
  submitMafiaNightAction,
  submitMafiaNightSleep,
} from "./engines/mafiaEngine";
import {
  advanceEmpireFromCountdown,
  finishEmpireFlash,
  finishEmpireLiveGame,
  guessEmpireWord,
  requestEmpireRewatch,
  startEmpireGame,
  submitEmpireWord,
  voteEmpireRewatch,
} from "./engines/empireEngine";
import { AVATAR_PALETTE } from "./engines/helpers";

interface SocketMeta {
  roomId: string;
  roomCode: string;
  playerId: string;
  passViewerId?: string;
}

const socketMetaMap = new Map<string, SocketMeta>();
const roomTimers = new Map<string, NodeJS.Timeout>();

function clearRoomTimer(roomId: string) {
  const existing = roomTimers.get(roomId);
  if (existing) {
    clearTimeout(existing);
    roomTimers.delete(roomId);
  }
}

async function resolveNextPassViewerId(roomId: string): Promise<string | null> {
  const [gs, players] = await Promise.all([
    prisma.gameState.findUnique({ where: { roomId } }),
    prisma.sessionPlayer.findMany({ where: { roomId }, orderBy: { seatOrder: "asc" } }),
  ]);
  if (!gs || players.length === 0) return null;

  const alive = players.filter((p) => p.isAlive);

  if (gs.phaseCode === "BUNKER_REVEAL" || gs.phaseCode === "EMPIRE_GUESS") {
    return gs.activePlayerId ?? alive[0]?.id ?? null;
  }

  if (gs.phaseCode === "BUNKER_VOTE" || gs.phaseCode === "BUNKER_TIEBREAK") {
    const voteStage = gs.phaseCode === "BUNKER_TIEBREAK" ? 2 : 1;
    const votes = await prisma.vote.findMany({
      where: { roomId, roundNumber: gs.roundNumber, voteStage },
      select: { voterPlayerId: true },
    });
    const votedSet = new Set(votes.map((v) => v.voterPlayerId));
    return alive.find((p) => !votedSet.has(p.id))?.id ?? alive[0]?.id ?? null;
  }

  if (gs.phaseCode === "MAFIA_VOTE") {
    const votes = await prisma.vote.findMany({
      where: { roomId, roundNumber: gs.roundNumber, voteStage: 1 },
      select: { voterPlayerId: true },
    });
    const votedSet = new Set(votes.map((v) => v.voterPlayerId));
    return alive.find((p) => !votedSet.has(p.id))?.id ?? alive[0]?.id ?? null;
  }

  if (gs.phaseCode === "MAFIA_NIGHT") {
    const actions = await prisma.mafiaNightAction.findMany({
      where: { roomId, roundNumber: gs.roundNumber, actionType: { not: "INFO" } },
      select: { actorPlayerId: true },
    });
    return resolveMafiaNightNextPassViewerId(
      alive.map((p) => p.id),
      actions.map((a) => a.actorPlayerId)
    );
  }

  if (gs.phaseCode === "EMPIRE_SUBMIT") {
    const subs = await prisma.empireSubmission.findMany({
      where: { roomId, isBot: false },
      select: { playerId: true },
    });
    const subSet = new Set(subs.map((s) => s.playerId).filter(Boolean));
    return players.find((p) => !subSet.has(p.id))?.id ?? players[0]?.id ?? null;
  }

  if (gs.phaseCode === "EMPIRE_LIVE_PLAY" && gs.empireRewatchActive) {
    const votes = await prisma.empireRewatchVote.findMany({
      where: { roomId, requestNumber: gs.empireRewatchCount },
      select: { voterPlayerId: true },
    });
    const votedSet = new Set(votes.map((v) => v.voterPlayerId));
    return players.find((p) => !votedSet.has(p.id))?.id ?? players[0]?.id ?? null;
  }

  return null;
}

async function broadcastRoomState(io: SocketIOServer, roomId: string) {
  const sockets = await io.in(roomId).fetchSockets();
  await Promise.all(
    sockets.map(async (s) => {
      const meta = socketMetaMap.get(s.id);
      if (!meta || meta.roomId !== roomId) return;
      const state = await buildPlayerRoomState(roomId, meta.playerId, meta.passViewerId);
      if (state) {
        s.emit("room:state", state);
      }
    })
  );
}

function scheduleEmpireFlow(io: SocketIOServer, roomId: string) {
  clearRoomTimer(roomId);
  // 1. After 5s countdown -> start memorize flash
  const t1 = setTimeout(async () => {
    try {
      const flashSec = await advanceEmpireFromCountdown(roomId);
      await broadcastRoomState(io, roomId);
      if (flashSec) {
        // 2. After flashSec -> hide list and move to LIVE_PLAY or GUESS
        const t2 = setTimeout(async () => {
          try {
            await finishEmpireFlash(roomId);
            await broadcastRoomState(io, roomId);
          } catch (err) {
            console.error("[EmpireTimer] finishFlash error:", err);
          }
        }, flashSec * 1000);
        roomTimers.set(roomId, t2);
      }
    } catch (err) {
      console.error("[EmpireTimer] countdown error:", err);
    }
  }, 5000);
  roomTimers.set(roomId, t1);
}

function scheduleEmpireRewatchHide(io: SocketIOServer, roomId: string) {
  clearRoomTimer(roomId);
  const t = setTimeout(async () => {
    try {
      await finishEmpireFlash(roomId);
      await broadcastRoomState(io, roomId);
    } catch (err) {
      console.error("[EmpireTimer] rewatch hide error:", err);
    }
  }, 5000);
  roomTimers.set(roomId, t);
}

function scheduleVoteDeadline(
  io: SocketIOServer,
  roomId: string,
  expectedPhase: "MAFIA_VOTE" | "BUNKER_VOTE" | "BUNKER_TIEBREAK",
  expectedRound: number,
  roundTimerSec: number,
  durationMs: number
) {
  clearRoomTimer(roomId);
  const t = setTimeout(async () => {
    try {
      const gs = await prisma.gameState.findUnique({ where: { roomId } });
      if (!gs || gs.phaseCode !== expectedPhase || gs.roundNumber !== expectedRound) {
        return;
      }

      if (expectedPhase === "MAFIA_VOTE") {
        await resolveMafiaDayVote(roomId);
        await broadcastRoomState(io, roomId);
        return;
      }

      const res = await resolveBunkerVote(roomId, roundTimerSec);
      await broadcastRoomState(io, roomId);
      if (res.nextPhaseCode === "BUNKER_TIEBREAK" || res.nextPhaseCode === "BUNKER_VOTE") {
        const nextGs = await prisma.gameState.findUnique({
          where: { roomId },
          select: { roundNumber: true },
        });
        scheduleVoteDeadline(
          io,
          roomId,
          res.nextPhaseCode,
          nextGs?.roundNumber ?? expectedRound,
          roundTimerSec,
          BUNKER_VOTE_DURATION_SEC * 1000
        );
      }
    } catch (err) {
      console.error("[VoteTimer] auto-resolve error:", err);
    }
  }, Math.max(1000, durationMs));
  roomTimers.set(roomId, t);
}

const DEFAULT_SUB_MODE: Record<"BUNKER" | "MAFIA" | "EMPIRE", string> = {
  BUNKER: "BUNKER_CLASSIC",
  MAFIA: "MAFIA_AUTO_HOST",
  EMPIRE: "EMPIRE_FLASH",
};

const joinSchema = z.object({
  code: z.string().trim().length(4),
  sessionToken: z.string().min(8).max(64),
});

const settingsSchema = z.object({
  gameTypeCode: z.enum(["BUNKER", "MAFIA", "EMPIRE"]).optional(),
  playModeCode: z.enum(["ONLINE", "IN_PERSON", "PASS_AND_PLAY"]).optional(),
  subModeCode: z.string().max(36).nullable().optional(),
  allowAdult: z.boolean().optional(),
  botWordsCount: z.number().int().min(0).max(5).optional(),
  revealDurationSec: z.number().int().min(5).max(10).optional(),
  bunkerSlots: z.number().int().min(1).max(8).nullable().optional(),
  roundTimerSec: z.number().int().min(20).max(180).optional(),
  mafiaConfig: z.record(z.string(), z.number().int().min(0).max(6)).optional(),
  empireThemeId: z.number().int().nullable().optional(),
  empireCustomTheme: z.string().trim().max(120).nullable().optional(),
});

export function registerSocketHandlers(io: SocketIOServer) {
  io.on("connection", (socket: Socket) => {
    socket.on("room:rejoin", async (rawPayload, ack?: (res: { ok: boolean; error?: string; roomClosed?: boolean }) => void) => {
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
          const existingRoom = await prisma.room.findUnique({
            where: { code },
            select: { id: true },
          });
          if (!existingRoom) {
            ack?.({
              ok: false,
              roomClosed: true,
              error: "Хост закрыл комнату. Все данные сессии удалены.",
            });
            return;
          }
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
          passViewerId: player.id,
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

        const {
          gameTypeCode,
          playModeCode,
          subModeCode,
          allowAdult,
          botWordsCount,
          revealDurationSec,
          bunkerSlots,
          roundTimerSec,
          mafiaConfig,
          empireThemeId,
          empireCustomTheme,
        } = parsed.data;

        const resolvedSubMode =
          subModeCode !== undefined
            ? subModeCode
            : gameTypeCode && gameTypeCode !== room.gameTypeCode
              ? DEFAULT_SUB_MODE[gameTypeCode]
              : undefined;

        await prisma.$transaction(async (tx) => {
          await tx.room.update({
            where: { id: meta.roomId },
            data: {
              ...(gameTypeCode ? { gameTypeCode } : {}),
              ...(playModeCode ? { playModeCode } : {}),
              ...(resolvedSubMode !== undefined ? { subModeCode: resolvedSubMode } : {}),
              ...(allowAdult !== undefined ? { allowAdult } : {}),
              ...(botWordsCount !== undefined ? { botWordsCount } : {}),
              ...(revealDurationSec !== undefined ? { revealDurationSec } : {}),
              ...(bunkerSlots !== undefined ? { bunkerSlots } : {}),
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
            const normalizedCustom =
              empireCustomTheme !== undefined
                ? empireCustomTheme && empireCustomTheme.trim().length > 0
                  ? empireCustomTheme.trim()
                  : null
                : undefined;

            const themePatch: {
              empireThemeId?: number | null;
              empireCustomTheme?: string | null;
            } = {};

            if (normalizedCustom && normalizedCustom.length > 0) {
              themePatch.empireCustomTheme = normalizedCustom;
              themePatch.empireThemeId = null;
            } else {
              if (empireThemeId !== undefined) {
                themePatch.empireThemeId = empireThemeId;
                if (empireThemeId !== null) {
                  themePatch.empireCustomTheme = null;
                }
              }
              if (normalizedCustom === null) {
                themePatch.empireCustomTheme = null;
              }
            }

            await tx.gameState.upsert({
              where: { roomId: meta.roomId },
              update: themePatch,
              create: {
                roomId: meta.roomId,
                phaseCode: "EMPIRE_SUBMIT",
                empireThemeId: themePatch.empireThemeId ?? null,
                empireCustomTheme: themePatch.empireCustomTheme ?? null,
              },
            });
          } else if (allowAdult === false) {
            const currentGs = await tx.gameState.findUnique({
              where: { roomId: meta.roomId },
              include: { empireTheme: true },
            });
            if (currentGs?.empireTheme?.isAdult) {
              await tx.gameState.update({
                where: { roomId: meta.roomId },
                data: { empireThemeId: null },
              });
            }
          }
        });

        ack?.({ ok: true });
        await broadcastRoomState(io, meta.roomId);
      } catch (err) {
        console.error("[Socket] update-settings error:", err);
        ack?.({ ok: false, error: "Не удалось сохранить настройки." });
      }
    });

    socket.on("room:add-local-player", async (rawPayload, ack?: (res: { ok: boolean; error?: string }) => void) => {
      try {
        const meta = socketMetaMap.get(socket.id);
        if (!meta) return;

        const room = await prisma.room.findUnique({
          where: { id: meta.roomId },
          include: { players: true },
        });
        if (!room || room.hostPlayerId !== meta.playerId || room.statusCode !== "LOBBY") {
          ack?.({ ok: false, error: "Добавлять игроков может только хост в лобби." });
          return;
        }

        const nickname = String((rawPayload as { nickname?: string })?.nickname ?? "").trim();
        if (nickname.length < 2 || nickname.length > 24) {
          ack?.({ ok: false, error: "Имя должно быть от 2 до 24 символов." });
          return;
        }
        if (room.players.length >= 16) {
          ack?.({ ok: false, error: "Максимум 16 игроков за столом." });
          return;
        }
        if (room.players.some((p) => p.nickname.toLowerCase() === nickname.toLowerCase())) {
          ack?.({ ok: false, error: "Игрок с таким именем уже есть за столом." });
          return;
        }

        const maxSeat = Math.max(0, ...room.players.map((p) => p.seatOrder));
        await prisma.sessionPlayer.create({
          data: {
            roomId: room.id,
            sessionToken: randomBytes(24).toString("hex"),
            nickname,
            avatarColor: AVATAR_PALETTE[room.players.length % AVATAR_PALETTE.length],
            seatOrder: maxSeat + 1,
            isHost: false,
            isAlive: true,
            isConnected: true,
          },
        });

        ack?.({ ok: true });
        await broadcastRoomState(io, room.id);
      } catch (err) {
        console.error("[Socket] add-local-player error:", err);
        ack?.({ ok: false, error: "Не удалось добавить игрока." });
      }
    });

    socket.on("room:remove-local-player", async (rawPayload, ack?: (res: { ok: boolean; error?: string }) => void) => {
      try {
        const meta = socketMetaMap.get(socket.id);
        if (!meta) return;

        const room = await prisma.room.findUnique({ where: { id: meta.roomId } });
        if (!room || room.hostPlayerId !== meta.playerId || room.statusCode !== "LOBBY") {
          ack?.({ ok: false, error: "Удалять игроков может только хост в лобби." });
          return;
        }

        const targetId = String((rawPayload as { playerId?: string })?.playerId ?? "");
        if (!targetId || targetId === meta.playerId) {
          ack?.({ ok: false, error: "Нельзя удалить хоста." });
          return;
        }

        await prisma.sessionPlayer.deleteMany({
          where: { id: targetId, roomId: room.id, isHost: false },
        });

        if (meta.passViewerId === targetId) {
          meta.passViewerId = meta.playerId;
        }

        ack?.({ ok: true });
        await broadcastRoomState(io, room.id);
      } catch (err) {
        console.error("[Socket] remove-local-player error:", err);
        ack?.({ ok: false, error: "Не удалось удалить игрока." });
      }
    });

    socket.on("room:switch-pass-player", async (rawPayload, ack?: (res: { ok: boolean; error?: string }) => void) => {
      try {
        const meta = socketMetaMap.get(socket.id);
        if (!meta) return;

        const room = await prisma.room.findUnique({ where: { id: meta.roomId } });
        if (!room || room.hostPlayerId !== meta.playerId || room.playModeCode !== "PASS_AND_PLAY") {
          ack?.({ ok: false, error: "Переключение доступно только хосту в режиме Pass & Play." });
          return;
        }

        const targetId = String((rawPayload as { playerId?: string })?.playerId ?? "");
        const target = await prisma.sessionPlayer.findFirst({
          where: { id: targetId, roomId: room.id },
        });
        if (!target) {
          ack?.({ ok: false, error: "Игрок не найден." });
          return;
        }

        meta.passViewerId = target.id;
        ack?.({ ok: true });
        const state = await buildPlayerRoomState(room.id, meta.playerId, meta.passViewerId);
        if (state) {
          socket.emit("room:state", state);
        }
      } catch (err) {
        console.error("[Socket] switch-pass-player error:", err);
        ack?.({ ok: false, error: "Не удалось переключить игрока." });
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

        clearRoomTimer(room.id);

        if (room.gameTypeCode === "BUNKER") {
          await startBunkerGame(room.id, room.roundTimerSec);
        } else if (room.gameTypeCode === "MAFIA") {
          await startMafiaGame(room.id);
        } else if (room.gameTypeCode === "EMPIRE") {
          await startEmpireGame(room.id);
        }

        if (room.playModeCode === "PASS_AND_PLAY") {
          const firstPlayer = await prisma.sessionPlayer.findFirst({
            where: { roomId: room.id },
            orderBy: { seatOrder: "asc" },
          });
          if (firstPlayer) {
            meta.passViewerId = firstPlayer.id;
          }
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

        clearRoomTimer(room.id);

        await prisma.$transaction(async (tx) => {
          await tx.bunkerPlayerCard.deleteMany({ where: { roomId: room.id } });
          await tx.bunkerRoomEvent.deleteMany({ where: { roomId: room.id } });
          await tx.mafiaPlayerRole.deleteMany({ where: { roomId: room.id } });
          await tx.mafiaNightAction.deleteMany({ where: { roomId: room.id } });
          await tx.mafiaNomination.deleteMany({ where: { roomId: room.id } });
          await tx.vote.deleteMany({ where: { roomId: room.id } });
          await tx.empireSubmission.deleteMany({ where: { roomId: room.id } });
          await tx.empireAllegiance.deleteMany({ where: { roomId: room.id } });
          await tx.empireRewatchVote.deleteMany({ where: { roomId: room.id } });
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

        clearRoomTimer(room.id);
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
        const actorId =
          room.playModeCode === "PASS_AND_PLAY" &&
          room.hostPlayerId === meta.playerId &&
          payload.actAsPlayerId
            ? String(payload.actAsPlayerId)
            : room.playModeCode === "PASS_AND_PLAY" &&
                room.hostPlayerId === meta.playerId &&
                meta.passViewerId
              ? meta.passViewerId
              : meta.playerId;

        let note: string | undefined;

        // BUNKER ACTIONS
        if (action === "bunker:begin-reveal") {
          if (room.hostPlayerId !== meta.playerId) throw new Error("Только хост может начать раунд.");
          await beginBunkerRevealPhase(room.id, room.roundTimerSec);
        } else if (action === "bunker:reveal-card") {
          await revealBunkerCard(
            room.id,
            actorId,
            String(payload.playerCardId ?? ""),
            room.roundTimerSec
          );
          const gsAfter = await prisma.gameState.findUnique({
            where: { roomId: room.id },
            select: { phaseCode: true, roundNumber: true, phaseEndsAt: true },
          });
          if (
            room.playModeCode !== "PASS_AND_PLAY" &&
            (gsAfter?.phaseCode === "BUNKER_VOTE" || gsAfter?.phaseCode === "BUNKER_TIEBREAK")
          ) {
            const ms = gsAfter.phaseEndsAt
              ? Math.max(1000, gsAfter.phaseEndsAt.getTime() - Date.now())
              : BUNKER_VOTE_DURATION_SEC * 1000;
            scheduleVoteDeadline(
              io,
              room.id,
              gsAfter.phaseCode,
              gsAfter.roundNumber,
              room.roundTimerSec,
              ms
            );
          } else {
            clearRoomTimer(room.id);
          }
        } else if (action === "bunker:use-special") {
          await useBunkerSpecialCard(
            room.id,
            actorId,
            String(payload.playerCardId ?? ""),
            payload.targetPlayerId ? String(payload.targetPlayerId) : undefined
          );
        } else if (action === "bunker:vote") {
          const res = await castBunkerVote(
            room.id,
            actorId,
            String(payload.targetPlayerId ?? ""),
            room.roundTimerSec
          );
          if (res.expired) {
            note = "Время голосования вышло — итоги подведены.";
          } else if (res.eliminatedNickname) {
            note = `Изгнан: ${res.eliminatedNickname}`;
          }
          const gsAfter = await prisma.gameState.findUnique({
            where: { roomId: room.id },
            select: { phaseCode: true, roundNumber: true, phaseEndsAt: true },
          });
          if (
            room.playModeCode !== "PASS_AND_PLAY" &&
            (gsAfter?.phaseCode === "BUNKER_VOTE" || gsAfter?.phaseCode === "BUNKER_TIEBREAK")
          ) {
            const ms = gsAfter.phaseEndsAt
              ? Math.max(1000, gsAfter.phaseEndsAt.getTime() - Date.now())
              : BUNKER_VOTE_DURATION_SEC * 1000;
            scheduleVoteDeadline(
              io,
              room.id,
              gsAfter.phaseCode,
              gsAfter.roundNumber,
              room.roundTimerSec,
              ms
            );
          } else {
            clearRoomTimer(room.id);
          }
        }
        // MAFIA ACTIONS
        else if (action === "mafia:next-phase") {
          if (room.hostPlayerId !== meta.playerId) throw new Error("Только хост может переключать фазу.");
          await advanceMafiaPhase(room.id, room.roundTimerSec);
          const gsAfter = await prisma.gameState.findUnique({
            where: { roomId: room.id },
            select: { phaseCode: true, roundNumber: true, phaseEndsAt: true },
          });
          if (room.playModeCode !== "PASS_AND_PLAY" && gsAfter?.phaseCode === "MAFIA_VOTE") {
            const ms = gsAfter.phaseEndsAt
              ? Math.max(1000, gsAfter.phaseEndsAt.getTime() - Date.now())
              : MAFIA_VOTE_DURATION_SEC * 1000;
            scheduleVoteDeadline(
              io,
              room.id,
              "MAFIA_VOTE",
              gsAfter.roundNumber,
              room.roundTimerSec,
              ms
            );
          } else {
            clearRoomTimer(room.id);
          }
        } else if (action === "mafia:nominate") {
          await nominateMafiaPlayer(room.id, actorId, String(payload.targetPlayerId ?? ""));
        } else if (action === "mafia:vote") {
          const res = await castMafiaVote(room.id, actorId, String(payload.targetPlayerId ?? ""));
          if (res.expired) {
            note = "Время голосования вышло — итоги подведены.";
          }
          const gsAfter = await prisma.gameState.findUnique({
            where: { roomId: room.id },
            select: { phaseCode: true, roundNumber: true, phaseEndsAt: true },
          });
          if (room.playModeCode !== "PASS_AND_PLAY" && gsAfter?.phaseCode === "MAFIA_VOTE") {
            const ms = gsAfter.phaseEndsAt
              ? Math.max(1000, gsAfter.phaseEndsAt.getTime() - Date.now())
              : MAFIA_VOTE_DURATION_SEC * 1000;
            scheduleVoteDeadline(
              io,
              room.id,
              "MAFIA_VOTE",
              gsAfter.roundNumber,
              room.roundTimerSec,
              ms
            );
          } else {
            clearRoomTimer(room.id);
          }
        } else if (action === "mafia:night-action") {
          await submitMafiaNightAction(room.id, actorId, String(payload.targetPlayerId ?? ""));
        } else if (action === "mafia:night-sleep") {
          await submitMafiaNightSleep(room.id, actorId);
        }
        // EMPIRE ACTIONS
        else if (action === "empire:submit") {
          const res = await submitEmpireWord(
            room.id,
            actorId,
            String(payload.word ?? "")
          );
          if (res.allSubmitted) {
            scheduleEmpireFlow(io, room.id);
          }
        } else if (action === "empire:begin-guess") {
          clearRoomTimer(room.id);
          await finishEmpireFlash(room.id);
        } else if (action === "empire:guess") {
          const res = await guessEmpireWord(
            room.id,
            actorId,
            String(payload.targetPlayerId ?? ""),
            String(payload.word ?? "")
          );
          note = res.message;
        } else if (action === "empire:request-rewatch") {
          await requestEmpireRewatch(room.id, actorId);
          note = "Запущено голосование за повторный просмотр списка!";
        } else if (action === "empire:vote-rewatch") {
          const res = await voteEmpireRewatch(room.id, actorId, Boolean(payload.voteYes));
          if (res.approved) {
            scheduleEmpireRewatchHide(io, room.id);
            note = "Список открыт на 5 секунд!";
          }
        } else if (action === "empire:finish-live") {
          if (room.hostPlayerId !== meta.playerId) throw new Error("Завершить партию может только хост.");
          clearRoomTimer(room.id);
          await finishEmpireLiveGame(room.id);
        } else {
          throw new Error("Неизвестное игровое действие.");
        }

        if (room.playModeCode === "PASS_AND_PLAY" && room.hostPlayerId === meta.playerId) {
          const nextViewer = await resolveNextPassViewerId(room.id);
          if (nextViewer) {
            meta.passViewerId = nextViewer;
          }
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
        const room = await prisma.room.findUnique({
          where: { id: meta.roomId },
          select: { playModeCode: true, hostPlayerId: true },
        });
        if (room?.playModeCode === "PASS_AND_PLAY" && room.hostPlayerId === meta.playerId) {
          await prisma.sessionPlayer.updateMany({
            where: { roomId: meta.roomId },
            data: { isConnected: false, lastSeenAt: new Date() },
          });
        } else {
          await prisma.sessionPlayer.updateMany({
            where: { id: meta.playerId },
            data: { isConnected: false, lastSeenAt: new Date() },
          });
        }
        const purged = await cleanupIfFinishedAndEmpty(meta.roomId);
        if (!purged) {
          await broadcastRoomState(io, meta.roomId);
        } else {
          clearRoomTimer(meta.roomId);
        }
      } catch (err) {
        console.error("[Socket] disconnect cleanup error:", err);
      }
    });
  });
}
