import { randomBytes } from "node:crypto";
import type { Server as SocketIOServer, Socket } from "socket.io";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { cleanupIfFinishedAndEmpty, cleanupRoomImmediately } from "./cleanup";
import {
  buildPlayerRoomState,
  loadRoomStateSnapshot,
  projectRoomStateForPlayer,
} from "./stateProjection";
import {
  autoRevealBunkerCard,
  beginBunkerRevealPhase,
  beginBunkerVotePhase,
  BUNKER_VOTE_DURATION_SEC,
  castBunkerVote,
  finishBunkerSpeech,
  handleBunkerPlayerKicked,
  resolveBunkerVote,
  revealBunkerCard,
  startBunkerGame,
  useBunkerSpecialCard,
} from "./engines/bunkerEngine";
import {
  advanceMafiaPhase,
  castMafiaVote,
  handleMafiaPlayerKicked,
  MAFIA_VOTE_DURATION_SEC,
  nominateMafiaPlayer,
  resolveMafiaDayVote,
  resolveMafiaNight,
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
  handleEmpirePlayerKicked,
  requestEmpireRewatch,
  startEmpireGame,
  submitEmpireWord,
  voteEmpireRewatch,
} from "./engines/empireEngine";
import { AVATAR_PALETTE } from "./engines/helpers";
import {
  banPlayerFromRoom,
  cancelHostTransfer,
  clearPlayerPresence,
  clearRoomPresence,
  getActiveSocketCount,
  getPlayerClientId,
  getPlayerConnectionStatus,
  isBannedFromRoom,
  markPlayerReconnecting,
  MIN_PLAYERS_BY_GAME,
  registerPlayerSocket,
  scheduleHostTransfer,
  unregisterPlayerSocket,
} from "./roomPresence";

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

  if (
    gs.phaseCode === "BUNKER_REVEAL" ||
    gs.phaseCode === "BUNKER_SPEECH" ||
    gs.phaseCode === "EMPIRE_GUESS"
  ) {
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
  if (sockets.length === 0) return;
  const snapshot = await loadRoomStateSnapshot(roomId);
  if (!snapshot) return;
  for (const s of sockets) {
    const meta = socketMetaMap.get(s.id);
    if (!meta || meta.roomId !== roomId) continue;
    const state = projectRoomStateForPlayer(snapshot, meta.playerId, meta.passViewerId);
    if (state) {
      s.emit("room:state", state);
    }
  }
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
  voteTimerSec: number,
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
        await schedulePhaseTimer(io, roomId);
        return;
      }

      await resolveBunkerVote(roomId, roundTimerSec, voteTimerSec);
      await broadcastRoomState(io, roomId);
      await schedulePhaseTimer(io, roomId);
    } catch (err) {
      console.error("[VoteTimer] auto-resolve error:", err);
    }
  }, Math.max(1000, durationMs));
  roomTimers.set(roomId, t);
}

async function schedulePhaseTimer(io: SocketIOServer, roomId: string) {
  const [room, gs] = await Promise.all([
    prisma.room.findUnique({
      where: { id: roomId },
      select: { playModeCode: true, roundTimerSec: true, voteTimerSec: true, statusCode: true },
    }),
    prisma.gameState.findUnique({
      where: { roomId },
      select: { phaseCode: true, roundNumber: true, activePlayerId: true, phaseEndsAt: true },
    }),
  ]);

  if (!room || !gs || room.statusCode !== "IN_PROGRESS" || room.playModeCode === "PASS_AND_PLAY") {
    clearRoomTimer(roomId);
    return;
  }

  if (gs.phaseCode === "BUNKER_VOTE" || gs.phaseCode === "BUNKER_TIEBREAK") {
    const ms = gs.phaseEndsAt
      ? Math.max(1000, gs.phaseEndsAt.getTime() - Date.now())
      : (room.voteTimerSec || BUNKER_VOTE_DURATION_SEC) * 1000;
    scheduleVoteDeadline(
      io,
      roomId,
      gs.phaseCode,
      gs.roundNumber,
      room.roundTimerSec,
      room.voteTimerSec,
      ms
    );
    return;
  }

  if (gs.phaseCode === "BUNKER_REVEAL" && gs.activePlayerId) {
    clearRoomTimer(roomId);
    if (room.roundTimerSec <= 0 || !gs.phaseEndsAt) {
      return;
    }
    const expectedRound = gs.roundNumber;
    const expectedActive = gs.activePlayerId;
    const ms = Math.max(1000, gs.phaseEndsAt.getTime() - Date.now());
    const t = setTimeout(async () => {
      try {
        await autoRevealBunkerCard(roomId, expectedRound, expectedActive, room.roundTimerSec);
        await broadcastRoomState(io, roomId);
        await schedulePhaseTimer(io, roomId);
      } catch (err) {
        console.error("[BunkerTimer] auto-reveal error:", err);
      }
    }, ms);
    roomTimers.set(roomId, t);
    return;
  }

  if (gs.phaseCode === "BUNKER_SPEECH" && gs.activePlayerId) {
    clearRoomTimer(roomId);
    if (room.roundTimerSec <= 0 || !gs.phaseEndsAt) {
      return;
    }
    const expectedRound = gs.roundNumber;
    const expectedActive = gs.activePlayerId;
    const ms = Math.max(1000, gs.phaseEndsAt.getTime() - Date.now());
    const t = setTimeout(async () => {
      try {
        const current = await prisma.gameState.findUnique({ where: { roomId } });
        if (
          !current ||
          current.phaseCode !== "BUNKER_SPEECH" ||
          current.roundNumber !== expectedRound ||
          current.activePlayerId !== expectedActive
        ) {
          return;
        }
        await finishBunkerSpeech(roomId, expectedActive, room.roundTimerSec, room.voteTimerSec, true);
        await broadcastRoomState(io, roomId);
        await schedulePhaseTimer(io, roomId);
      } catch (err) {
        console.error("[BunkerTimer] speech auto-finish error:", err);
      }
    }, ms);
    roomTimers.set(roomId, t);
    return;
  }

  if (gs.phaseCode === "BUNKER_DISCUSS") {
    clearRoomTimer(roomId);
    if (!gs.phaseEndsAt) {
      return;
    }
    const expectedRound = gs.roundNumber;
    const ms = Math.max(1000, gs.phaseEndsAt.getTime() - Date.now());
    const t = setTimeout(async () => {
      try {
        const current = await prisma.gameState.findUnique({ where: { roomId } });
        if (
          !current ||
          current.phaseCode !== "BUNKER_DISCUSS" ||
          current.roundNumber !== expectedRound
        ) {
          return;
        }
        await beginBunkerVotePhase(roomId, room.voteTimerSec);
        await broadcastRoomState(io, roomId);
        await schedulePhaseTimer(io, roomId);
      } catch (err) {
        console.error("[BunkerTimer] discuss auto-vote error:", err);
      }
    }, ms);
    roomTimers.set(roomId, t);
    return;
  }

  if (gs.phaseCode === "MAFIA_VOTE") {
    const ms = gs.phaseEndsAt
      ? Math.max(1000, gs.phaseEndsAt.getTime() - Date.now())
      : MAFIA_VOTE_DURATION_SEC * 1000;
    scheduleVoteDeadline(
      io,
      roomId,
      "MAFIA_VOTE",
      gs.roundNumber,
      room.roundTimerSec,
      room.voteTimerSec,
      ms
    );
    return;
  }

  if (gs.phaseCode === "MAFIA_LAST_WORD") {
    clearRoomTimer(roomId);
    if (!gs.phaseEndsAt) {
      return;
    }
    const expectedRound = gs.roundNumber;
    const ms = Math.max(1000, gs.phaseEndsAt.getTime() - Date.now());
    const t = setTimeout(async () => {
      try {
        const current = await prisma.gameState.findUnique({ where: { roomId } });
        if (
          !current ||
          current.phaseCode !== "MAFIA_LAST_WORD" ||
          current.roundNumber !== expectedRound
        ) {
          return;
        }
        await advanceMafiaPhase(roomId, room.roundTimerSec);
        await broadcastRoomState(io, roomId);
        await schedulePhaseTimer(io, roomId);
      } catch (err) {
        console.error("[MafiaTimer] last-word auto-advance error:", err);
      }
    }, ms);
    roomTimers.set(roomId, t);
    return;
  }

  if (gs.phaseCode === "MAFIA_NIGHT") {
    clearRoomTimer(roomId);
    const expectedRound = gs.roundNumber;
    const ms = gs.phaseEndsAt
      ? Math.max(1000, gs.phaseEndsAt.getTime() - Date.now())
      : 45_000;
    const t = setTimeout(async () => {
      try {
        const current = await prisma.gameState.findUnique({ where: { roomId } });
        if (!current || current.phaseCode !== "MAFIA_NIGHT" || current.roundNumber !== expectedRound) {
          return;
        }
        await resolveMafiaNight(roomId);
        await broadcastRoomState(io, roomId);
        await schedulePhaseTimer(io, roomId);
      } catch (err) {
        console.error("[MafiaTimer] night auto-resolve error:", err);
      }
    }, ms);
    roomTimers.set(roomId, t);
    return;
  }

  clearRoomTimer(roomId);
}

async function kickSocketsForPlayer(
  io: SocketIOServer,
  roomId: string,
  playerId: string,
  message: string
) {
  const sockets = await io.in(roomId).fetchSockets();
  for (const s of sockets) {
    const m = socketMetaMap.get(s.id);
    if (m && m.roomId === roomId && m.playerId === playerId) {
      s.emit("room:kicked", { message });
      socketMetaMap.delete(s.id);
      s.leave(roomId);
      s.disconnect(true);
    }
  }
}

const DEFAULT_SUB_MODE: Record<"BUNKER" | "MAFIA" | "EMPIRE", string> = {
  BUNKER: "BUNKER_CLASSIC",
  MAFIA: "MAFIA_AUTO_HOST",
  EMPIRE: "EMPIRE_FLASH",
};

const joinSchema = z.object({
  code: z.string().trim().length(4),
  sessionToken: z.string().min(8).max(64),
  clientId: z.string().max(64).optional(),
});

const settingsSchema = z.object({
  gameTypeCode: z.enum(["BUNKER", "MAFIA", "EMPIRE"]).optional(),
  playModeCode: z.enum(["ONLINE", "IN_PERSON", "PASS_AND_PLAY"]).optional(),
  subModeCode: z.string().max(36).nullable().optional(),
  allowAdult: z.boolean().optional(),
  botWordsCount: z.number().int().min(0).max(5).optional(),
  revealDurationSec: z.number().int().min(5).max(10).optional(),
  bunkerSlots: z.number().int().min(1).max(8).nullable().optional(),
  roundTimerSec: z.union([z.literal(0), z.number().int().min(20).max(180)]).optional(),
  voteTimerSec: z.number().int().min(30).max(180).optional(),
  mafiaConfig: z.record(z.string(), z.number().int().min(0).max(6)).optional(),
  empireThemeId: z.number().int().nullable().optional(),
  empireCustomTheme: z.string().trim().max(120).nullable().optional(),
});

export function registerSocketHandlers(io: SocketIOServer) {
  io.on("connection", (socket: Socket) => {
    socket.on("room:rejoin", async (rawPayload, ack?: (res: { ok: boolean; error?: string; roomClosed?: boolean; kicked?: boolean }) => void) => {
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
          if (isBannedFromRoom(existingRoom.id, { clientId: parsed.data.clientId })) {
            ack?.({
              ok: false,
              kicked: true,
              error: "Вы были исключены из этой комнаты хостом.",
            });
            return;
          }
          ack?.({ ok: false, error: "Сессия не найдена или комната уже закрыта." });
          return;
        }

        registerPlayerSocket(player.id, socket.id, parsed.data.clientId);
        if (player.room.hostPlayerId === player.id) {
          cancelHostTransfer(player.roomId);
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
          voteTimerSec,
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
              ...(roundTimerSec !== undefined ? { roundTimerSec } : {}),
              ...(voteTimerSec !== undefined ? { voteTimerSec } : {}),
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

    const executeKick = async (
      socketRef: Socket,
      targetId: string,
      ack?: (res: { ok: boolean; error?: string; note?: string }) => void
    ) => {
      const meta = socketMetaMap.get(socketRef.id);
      if (!meta) return;

      const room = await prisma.room.findUnique({ where: { id: meta.roomId } });
      if (!room || room.hostPlayerId !== meta.playerId) {
        ack?.({ ok: false, error: "Исключать игроков может только хост." });
        return;
      }

      if (!targetId || targetId === meta.playerId) {
        ack?.({ ok: false, error: "Нельзя исключить самого себя." });
        return;
      }

      const target = await prisma.sessionPlayer.findFirst({
        where: { id: targetId, roomId: room.id },
      });
      if (!target) {
        ack?.({ ok: false, error: "Игрок не найден." });
        return;
      }

      if (room.playModeCode !== "PASS_AND_PLAY") {
        banPlayerFromRoom(room.id, {
          clientId: getPlayerClientId(target.id),
          nickname: target.nickname,
        });
        await kickSocketsForPlayer(io, room.id, target.id, "Вы были исключены хостом.");
        clearPlayerPresence(target.id);
      }

      if (meta.passViewerId === targetId) {
        meta.passViewerId = meta.playerId;
      }

      if (room.statusCode === "LOBBY" || room.statusCode === "FINISHED") {
        await prisma.sessionPlayer.deleteMany({
          where: { id: target.id, roomId: room.id, isHost: false },
        });
        const note = `Игрок ${target.nickname} исключён хостом.`;
        if (room.playModeCode !== "PASS_AND_PLAY") {
          io.to(room.id).emit("room:notice", { message: note });
        }
        ack?.({ ok: true, note });
        await broadcastRoomState(io, room.id);
        return;
      }

      // IN_PROGRESS kick
      let note = `Игрок ${target.nickname} исключён хостом.`;
      if (room.gameTypeCode === "BUNKER") {
        const res = await handleBunkerPlayerKicked(
          room.id,
          target.id,
          room.roundTimerSec,
          room.voteTimerSec
        );
        note = res.note;
        await schedulePhaseTimer(io, room.id);
      } else if (room.gameTypeCode === "MAFIA") {
        const res = await handleMafiaPlayerKicked(room.id, target.id);
        note = res.note;
        await schedulePhaseTimer(io, room.id);
      } else if (room.gameTypeCode === "EMPIRE") {
        const res = await handleEmpirePlayerKicked(room.id, target.id);
        note = res.note;
        if (res.startEmpireFlow) {
          scheduleEmpireFlow(io, room.id);
        } else if (res.startRewatchHide) {
          scheduleEmpireRewatchHide(io, room.id);
        } else {
          await schedulePhaseTimer(io, room.id);
        }
      }

      io.to(room.id).emit("room:notice", { message: note });
      ack?.({ ok: true, note });
      await broadcastRoomState(io, room.id);
    };

    socket.on("room:remove-local-player", async (rawPayload, ack?: (res: { ok: boolean; error?: string; note?: string }) => void) => {
      try {
        const targetId = String((rawPayload as { playerId?: string })?.playerId ?? "");
        await executeKick(socket, targetId, ack);
      } catch (err) {
        console.error("[Socket] remove-local-player error:", err);
        ack?.({ ok: false, error: "Не удалось удалить игрока." });
      }
    });

    socket.on("room:kick-player", async (rawPayload, ack?: (res: { ok: boolean; error?: string; note?: string }) => void) => {
      try {
        const targetId = String((rawPayload as { playerId?: string })?.playerId ?? "");
        await executeKick(socket, targetId, ack);
      } catch (err) {
        console.error("[Socket] kick-player error:", err);
        ack?.({ ok: false, error: "Не удалось исключить игрока." });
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

    socket.on("room:start", async (ack?: (res: { ok: boolean; error?: string; note?: string }) => void) => {
      try {
        const meta = socketMetaMap.get(socket.id);
        if (!meta) return;

        const room = await prisma.room.findUnique({
          where: { id: meta.roomId },
          include: { players: { orderBy: { seatOrder: "asc" } } },
        });
        if (!room || room.hostPlayerId !== meta.playerId) {
          ack?.({ ok: false, error: "Запустить игру может только хост." });
          return;
        }

        let startNote: string | undefined;

        if (room.playModeCode !== "PASS_AND_PLAY") {
          const withStatus = room.players.map((p) => ({
            player: p,
            status: getPlayerConnectionStatus(p),
          }));

          const reconnectingPlayers = withStatus.filter((w) => w.status === "reconnecting");
          if (reconnectingPlayers.length > 0) {
            const names = reconnectingPlayers.map((w) => w.player.nickname).join(", ");
            ack?.({
              ok: false,
              error: `Игрок ${names} переподключается — подождите пару секунд или исключите его.`,
            });
            return;
          }

          const onlinePlayers = withStatus.filter((w) => w.status === "online");
          const offlinePlayers = withStatus.filter((w) => w.status === "offline" && !w.player.isHost);
          const minRequired =
            MIN_PLAYERS_BY_GAME[room.gameTypeCode as "BUNKER" | "MAFIA" | "EMPIRE"] ?? 3;

          if (onlinePlayers.length < minRequired) {
            ack?.({
              ok: false,
              error: `Для игры нужно минимум ${minRequired} онлайн-игроков (сейчас в сети: ${onlinePlayers.length}).`,
            });
            return;
          }

          if (offlinePlayers.length > 0) {
            const offlineIds = offlinePlayers.map((w) => w.player.id);
            const offlineNames = offlinePlayers.map((w) => w.player.nickname).join(", ");
            for (const w of offlinePlayers) {
              await kickSocketsForPlayer(
                io,
                room.id,
                w.player.id,
                "Вы были отключены и удалены перед стартом партии."
              );
              clearPlayerPresence(w.player.id);
            }
            await prisma.sessionPlayer.deleteMany({
              where: { id: { in: offlineIds }, roomId: room.id },
            });
            startNote = `Оффлайн-игроки удалены перед стартом: ${offlineNames}.`;
            io.to(room.id).emit("room:notice", { message: startNote });
          }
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
        } else {
          await schedulePhaseTimer(io, room.id);
        }

        ack?.({ ok: true, note: startNote });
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

        meta.passViewerId = meta.playerId;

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
        const players = await prisma.sessionPlayer.findMany({
          where: { roomId: meta.roomId },
          select: { id: true },
        });
        clearRoomPresence(
          room.id,
          players.map((p) => p.id)
        );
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
          await beginBunkerRevealPhase(room.id, room.roundTimerSec, room.voteTimerSec);
          await schedulePhaseTimer(io, room.id);
        } else if (action === "bunker:reveal-card") {
          await revealBunkerCard(
            room.id,
            actorId,
            String(payload.playerCardId ?? ""),
            room.roundTimerSec
          );
          await schedulePhaseTimer(io, room.id);
        } else if (action === "bunker:finish-speech") {
          await finishBunkerSpeech(
            room.id,
            actorId,
            room.roundTimerSec,
            room.voteTimerSec,
            room.hostPlayerId === meta.playerId
          );
          await schedulePhaseTimer(io, room.id);
        } else if (action === "bunker:begin-vote") {
          if (room.hostPlayerId !== meta.playerId) {
            throw new Error("Только хост может начать голосование.");
          }
          await beginBunkerVotePhase(room.id, room.voteTimerSec);
          await schedulePhaseTimer(io, room.id);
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
            room.roundTimerSec,
            room.voteTimerSec
          );
          if (res.expired) {
            note = "Время голосования вышло — итоги подведены.";
          } else if (res.eliminatedNickname) {
            note = `Изгнан: ${res.eliminatedNickname}`;
          }
          await schedulePhaseTimer(io, room.id);
        }
        // MAFIA ACTIONS
        else if (action === "mafia:next-phase") {
          const gsNow = await prisma.gameState.findUnique({
            where: { roomId: room.id },
            select: { phaseCode: true, activePlayerId: true },
          });
          const canFinishLastWord =
            gsNow?.phaseCode === "MAFIA_LAST_WORD" && gsNow.activePlayerId === actorId;
          if (room.hostPlayerId !== meta.playerId && !canFinishLastWord) {
            throw new Error("Только хост может переключать фазу.");
          }
          await advanceMafiaPhase(room.id, room.roundTimerSec);
          await schedulePhaseTimer(io, room.id);
        } else if (action === "mafia:nominate") {
          await nominateMafiaPlayer(room.id, actorId, String(payload.targetPlayerId ?? ""));
        } else if (action === "mafia:vote") {
          const res = await castMafiaVote(room.id, actorId, String(payload.targetPlayerId ?? ""));
          if (res.expired) {
            note = "Время голосования вышло — итоги подведены.";
          }
          await schedulePhaseTimer(io, room.id);
        } else if (action === "mafia:night-action") {
          await submitMafiaNightAction(room.id, actorId, String(payload.targetPlayerId ?? ""));
          await schedulePhaseTimer(io, room.id);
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

      const remainingSockets = unregisterPlayerSocket(meta.playerId, socket.id);
      if (remainingSockets > 0) {
        return;
      }

      try {
        const room = await prisma.room.findUnique({
          where: { id: meta.roomId },
          select: { playModeCode: true, hostPlayerId: true, statusCode: true },
        });
        if (!room) return;

        if (room.playModeCode === "PASS_AND_PLAY" && room.hostPlayerId === meta.playerId) {
          await prisma.sessionPlayer.updateMany({
            where: { roomId: meta.roomId },
            data: { isConnected: false, lastSeenAt: new Date() },
          });
          const purged = await cleanupIfFinishedAndEmpty(meta.roomId);
          if (purged) {
            clearRoomTimer(meta.roomId);
            clearRoomPresence(meta.roomId);
          } else {
            await broadcastRoomState(io, meta.roomId);
          }
          return;
        }

        // Start reconnect grace period (reconnecting -> offline after RECONNECT_GRACE_MS)
        markPlayerReconnecting(meta.playerId, async () => {
          try {
            if (getActiveSocketCount(meta.playerId) > 0) return;
            await prisma.sessionPlayer.updateMany({
              where: { id: meta.playerId },
              data: { isConnected: false, lastSeenAt: new Date() },
            });
            const purged = await cleanupIfFinishedAndEmpty(meta.roomId);
            if (purged) {
              clearRoomTimer(meta.roomId);
              clearRoomPresence(meta.roomId);
            } else {
              await broadcastRoomState(io, meta.roomId);
            }
          } catch (err) {
            console.error("[Socket] grace-offline error:", err);
          }
        });

        await broadcastRoomState(io, meta.roomId);

        // Schedule automatic host transfer if the host stays offline for HOST_TRANSFER_MS
        if (room.hostPlayerId === meta.playerId) {
          scheduleHostTransfer(meta.roomId, async () => {
            try {
              if (getActiveSocketCount(meta.playerId) > 0) return;
              const currentRoom = await prisma.room.findUnique({
                where: { id: meta.roomId },
                include: { players: { orderBy: { seatOrder: "asc" } } },
              });
              if (!currentRoom || currentRoom.hostPlayerId !== meta.playerId) return;

              const onlineCandidates = currentRoom.players.filter(
                (p) =>
                  p.id !== meta.playerId &&
                  getPlayerConnectionStatus(p) === "online"
              );
              const nextHost =
                (currentRoom.statusCode === "IN_PROGRESS"
                  ? onlineCandidates.find((p) => p.isAlive)
                  : undefined) ?? onlineCandidates[0];
              if (!nextHost) return;

              await prisma.$transaction([
                prisma.sessionPlayer.updateMany({
                  where: { roomId: currentRoom.id },
                  data: { isHost: false },
                }),
                prisma.sessionPlayer.update({
                  where: { id: nextHost.id },
                  data: { isHost: true },
                }),
                prisma.room.update({
                  where: { id: currentRoom.id },
                  data: { hostPlayerId: nextHost.id, lastActivityAt: new Date() },
                }),
              ]);

              io.to(currentRoom.id).emit("room:notice", {
                message: `Хост вышел из сети — права хоста переданы игроку ${nextHost.nickname}.`,
              });
              await broadcastRoomState(io, currentRoom.id);
            } catch (err) {
              console.error("[Socket] host-transfer error:", err);
            }
          });
        }
      } catch (err) {
        console.error("[Socket] disconnect cleanup error:", err);
      }
    });
  });
}
