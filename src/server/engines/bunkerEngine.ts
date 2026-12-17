import { prisma } from "@/lib/prisma";
import { shuffleArray } from "./helpers";

export const BUNKER_VOTE_DURATION_SEC = 60;

export interface BunkerTallyResult {
  eliminatedPlayerId: string | null;
  tiedCandidateIds: string[];
  counts: Record<string, number>;
}

/**
 * Pure vote tallying helper for Bunker (and reusable for tiebreak).
 */
export function tallyBunkerVotes(
  votes: { voterPlayerId: string; targetPlayerId: string }[]
): BunkerTallyResult {
  const counts: Record<string, number> = {};
  for (const v of votes) {
    counts[v.targetPlayerId] = (counts[v.targetPlayerId] ?? 0) + 1;
  }

  const entries = Object.entries(counts);
  if (entries.length === 0) {
    return { eliminatedPlayerId: null, tiedCandidateIds: [], counts };
  }

  const maxVotes = Math.max(...entries.map(([, c]) => c));
  const topCandidates = entries.filter(([, c]) => c === maxVotes).map(([id]) => id);

  if (topCandidates.length === 1) {
    return {
      eliminatedPlayerId: topCandidates[0],
      tiedCandidateIds: [],
      counts,
    };
  }

  return {
    eliminatedPlayerId: null,
    tiedCandidateIds: topCandidates,
    counts,
  };
}

/**
 * Pure survival verdict helper for Bunker finale.
 */
export function evaluateBunkerSurvival(
  survivorUtilityTotal: number,
  survivorCount: number,
  catastropheSeverity: number
): { survived: boolean; summary: string } {
  const threshold = survivorCount * 11 + catastropheSeverity;
  const survived = survivorUtilityTotal >= threshold;
  const summary = survived
    ? `Выжившие (${survivorCount} чел.) успешно преодолели катастрофу! Суммарная полезность команды: ${survivorUtilityTotal} (порог: ${threshold}).`
    : `Убежище не выдержало испытания: команде не хватило ключевых навыков. Полезность: ${survivorUtilityTotal} (нужно было ${threshold}).`;

  return { survived, summary };
}

export async function triggerBunkerEvent(
  roomId: string,
  roundNumber: number,
  allowAdult: boolean
) {
  const existingEvents = await prisma.bunkerRoomEvent.findMany({
    where: { roomId },
    select: { eventId: true },
  });
  const usedIds = new Set(existingEvents.map((e) => e.eventId));

  const pool = await prisma.bunkerEvent.findMany({
    where: allowAdult ? undefined : { isAdult: false },
  });
  const fresh = pool.filter((e) => !usedIds.has(e.id));
  const candidates = fresh.length > 0 ? fresh : pool;
  if (candidates.length === 0) return null;

  const picked = candidates[Math.floor(Math.random() * candidates.length)];
  return prisma.bunkerRoomEvent.create({
    data: {
      roomId,
      roundNumber,
      eventId: picked.id,
    },
    include: { event: true },
  });
}

/**
 * Pure helper to resolve the number of Bunker slots for a game.
 */
export function resolveBunkerSlots(
  playerCount: number,
  configuredSlots?: number | null
): number {
  if (configuredSlots && configuredSlots > 0) {
    return Math.min(Math.max(1, configuredSlots), Math.max(1, playerCount - 1));
  }
  return Math.max(1, Math.floor(playerCount / 2));
}

export async function startBunkerGame(roomId: string, roundTimerSec: number) {
  const room = await prisma.room.findUnique({ where: { id: roomId } });
  if (!room) throw new Error("Комната не найдена.");

  const players = await prisma.sessionPlayer.findMany({
    where: { roomId },
    orderBy: { seatOrder: "asc" },
  });

  if (players.length < 4) {
    throw new Error("Для игры «Бункер» нужно минимум 4 игрока.");
  }

  const adultFilter = room.allowAdult ? undefined : { isAdult: false };
  const catastrophes = await prisma.bunkerCatastrophe.findMany({ where: adultFilter });
  const facilities = await prisma.bunkerFacility.findMany({ where: adultFilter });
  const allCards = await prisma.bunkerCard.findMany({ where: adultFilter });

  if (catastrophes.length === 0 || facilities.length === 0 || allCards.length === 0) {
    throw new Error("Справочники «Бункера» не заполнены.");
  }

  const catastrophe = catastrophes[Math.floor(Math.random() * catastrophes.length)];
  const facility = facilities[Math.floor(Math.random() * facilities.length)];
  const slotsTotal = resolveBunkerSlots(players.length, room.bunkerSlots);

  // Deal all 8 categories so no card repeats in the room
  const categories = [
    "PROFESSION",
    "BIOLOGY",
    "HEALTH",
    "PHOBIA",
    "HOBBY",
    "LUGGAGE",
    "FACT",
    "SPECIAL_ACTION",
  ];
  const dealtRows: { roomId: string; playerId: string; cardId: number }[] = [];

  for (const cat of categories) {
    const pool = shuffleArray(allCards.filter((c) => c.categoryCode === cat));
    if (pool.length < players.length) {
      throw new Error(`Недостаточно карт категории ${cat} для ${players.length} игроков.`);
    }
    players.forEach((player, idx) => {
      dealtRows.push({
        roomId,
        playerId: player.id,
        cardId: pool[idx].id,
      });
    });
  }

  await prisma.$transaction(async (tx) => {
    await tx.bunkerPlayerCard.deleteMany({ where: { roomId } });
    await tx.bunkerRoomEvent.deleteMany({ where: { roomId } });
    await tx.vote.deleteMany({ where: { roomId } });

    await tx.sessionPlayer.updateMany({
      where: { roomId },
      data: { isAlive: true },
    });

    await tx.bunkerPlayerCard.createMany({ data: dealtRows });

    await tx.room.update({
      where: { id: roomId },
      data: { statusCode: "IN_PROGRESS", lastActivityAt: new Date() },
    });

    await tx.gameState.upsert({
      where: { roomId },
      update: {
        phaseCode: "BUNKER_CATASTROPHE",
        roundNumber: 1,
        activePlayerId: players[0].id,
        phaseEndsAt: new Date(Date.now() + Math.min(roundTimerSec, 45) * 1000),
        bunkerCatastropheId: catastrophe.id,
        bunkerFacilityId: facility.id,
        bunkerSlotsTotal: slotsTotal,
        winnerSummary: null,
      },
      create: {
        roomId,
        phaseCode: "BUNKER_CATASTROPHE",
        roundNumber: 1,
        activePlayerId: players[0].id,
        phaseEndsAt: new Date(Date.now() + Math.min(roundTimerSec, 45) * 1000),
        bunkerCatastropheId: catastrophe.id,
        bunkerFacilityId: facility.id,
        bunkerSlotsTotal: slotsTotal,
      },
    });
  });

  if (room.subModeCode === "BUNKER_HARDCORE") {
    await triggerBunkerEvent(roomId, 1, room.allowAdult);
  }
}

export async function beginBunkerRevealPhase(roomId: string, roundTimerSec: number) {
  const alivePlayers = await prisma.sessionPlayer.findMany({
    where: { roomId, isAlive: true },
    orderBy: { seatOrder: "asc" },
  });
  if (alivePlayers.length === 0) return;

  await prisma.gameState.update({
    where: { roomId },
    data: {
      phaseCode: "BUNKER_REVEAL",
      activePlayerId: alivePlayers[0].id,
      phaseEndsAt: new Date(Date.now() + roundTimerSec * 1000),
    },
  });
}

export async function revealBunkerCard(
  roomId: string,
  playerId: string,
  playerCardId: string,
  roundTimerSec: number
) {
  const gs = await prisma.gameState.findUnique({ where: { roomId } });
  if (!gs || gs.phaseCode !== "BUNKER_REVEAL") {
    throw new Error("Сейчас не фаза вскрытия карт.");
  }
  if (gs.activePlayerId !== playerId) {
    throw new Error("Сейчас ход другого игрока.");
  }

  const pCard = await prisma.bunkerPlayerCard.findUnique({
    where: { id: playerCardId },
    include: { card: true },
  });

  if (!pCard || pCard.roomId !== roomId || pCard.playerId !== playerId) {
    throw new Error("Карта не найдена.");
  }
  if (pCard.isRevealed) {
    throw new Error("Эта карта уже вскрыта.");
  }
  if (pCard.card.categoryCode === "SPECIAL_ACTION") {
    throw new Error("Особую карту нужно применить, а не вскрывать как характеристику.");
  }
  if (gs.roundNumber === 1 && pCard.card.categoryCode !== "PROFESSION") {
    throw new Error("В 1-м раунде обязательно вскрывается «Профессия».");
  }

  await prisma.bunkerPlayerCard.update({
    where: { id: playerCardId },
    data: { isRevealed: true, revealedInRound: gs.roundNumber },
  });

  // Advance to next alive player who hasn't revealed a card this round
  const alivePlayers = await prisma.sessionPlayer.findMany({
    where: { roomId, isAlive: true },
    orderBy: { seatOrder: "asc" },
  });

  const revealedThisRound = await prisma.bunkerPlayerCard.findMany({
    where: { roomId, revealedInRound: gs.roundNumber },
    select: { playerId: true },
  });
  const revealedSet = new Set(revealedThisRound.map((r) => r.playerId));

  const currentIndex = alivePlayers.findIndex((p) => p.id === playerId);
  let nextPlayerId: string | null = null;
  for (let offset = 1; offset <= alivePlayers.length; offset++) {
    const candidate = alivePlayers[(currentIndex + offset) % alivePlayers.length];
    if (!revealedSet.has(candidate.id)) {
      nextPlayerId = candidate.id;
      break;
    }
  }

  if (nextPlayerId) {
    await prisma.gameState.update({
      where: { roomId },
      data: {
        activePlayerId: nextPlayerId,
        phaseEndsAt: new Date(Date.now() + roundTimerSec * 1000),
      },
    });
  } else {
    // Everyone revealed a card this round -> start secret vote
    await prisma.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "BUNKER_VOTE",
        activePlayerId: null,
        phaseEndsAt: new Date(Date.now() + BUNKER_VOTE_DURATION_SEC * 1000),
      },
    });
  }
}

export async function useBunkerSpecialCard(
  roomId: string,
  playerId: string,
  playerCardId: string,
  targetPlayerId?: string
) {
  const pCard = await prisma.bunkerPlayerCard.findUnique({
    where: { id: playerCardId },
    include: { card: true },
  });

  if (!pCard || pCard.roomId !== roomId || pCard.playerId !== playerId) {
    throw new Error("Карта не найдена.");
  }
  if (pCard.card.categoryCode !== "SPECIAL_ACTION") {
    throw new Error("Это не особая карта действия.");
  }
  if (pCard.isUsed) {
    throw new Error("Особая карта уже использована.");
  }

  const effect = pCard.card.actionEffectCode;
  const room = await prisma.room.findUnique({ where: { id: roomId } });
  const allowAdult = room?.allowAdult ?? true;

  let shouldTriggerEventRound: number | null = null;

  await prisma.$transaction(async (tx) => {
    if (effect === "SWAP_PROFESSION" || effect === "SWAP_LUGGAGE" || effect === "SWAP_HEALTH") {
      if (!targetPlayerId || targetPlayerId === playerId) {
        throw new Error("Выберите другого игрока для обмена.");
      }
      const targetCat =
        effect === "SWAP_PROFESSION"
          ? "PROFESSION"
          : effect === "SWAP_LUGGAGE"
            ? "LUGGAGE"
            : "HEALTH";
      const myTargetCard = await tx.bunkerPlayerCard.findFirst({
        where: { roomId, playerId, card: { categoryCode: targetCat } },
      });
      const otherTargetCard = await tx.bunkerPlayerCard.findFirst({
        where: { roomId, playerId: targetPlayerId, card: { categoryCode: targetCat } },
      });
      if (!myTargetCard || !otherTargetCard) {
        throw new Error("Карта для обмена не найдена.");
      }
      const myCardId = myTargetCard.cardId;
      const otherCardId = otherTargetCard.cardId;
      // Swap cardId avoiding unique (roomId, cardId) collision
      await tx.bunkerPlayerCard.delete({ where: { id: myTargetCard.id } });
      await tx.bunkerPlayerCard.update({
        where: { id: otherTargetCard.id },
        data: { cardId: myCardId },
      });
      await tx.bunkerPlayerCard.create({
        data: {
          roomId,
          playerId,
          cardId: otherCardId,
          isRevealed: myTargetCard.isRevealed,
          revealedInRound: myTargetCard.revealedInRound,
        },
      });
    } else if (effect === "HEAL_PLAYER") {
      const target = targetPlayerId ?? playerId;
      const healthyCard = await tx.bunkerCard.findFirst({
        where: { categoryCode: "HEALTH", title: "Абсолютно здоров" },
      });
      const existingHealth = await tx.bunkerPlayerCard.findFirst({
        where: { roomId, playerId: target, card: { categoryCode: "HEALTH" } },
      });
      if (healthyCard && existingHealth) {
        const taken = await tx.bunkerPlayerCard.findFirst({
          where: { roomId, cardId: healthyCard.id },
        });
        const altHealthy = taken
          ? await tx.bunkerCard.findFirst({
              where: { categoryCode: "HEALTH", title: "Идеальное здоровье" },
            })
          : healthyCard;
        if (altHealthy) {
          const altTaken = await tx.bunkerPlayerCard.findFirst({
            where: { roomId, cardId: altHealthy.id },
          });
          if (!altTaken) {
            await tx.bunkerPlayerCard.update({
              where: { id: existingHealth.id },
              data: { cardId: altHealthy.id, isRevealed: true },
            });
          }
        }
      }
    } else if (effect === "FORCE_REVEAL_HEALTH") {
      if (!targetPlayerId) {
        throw new Error("Выберите игрока для медосмотра.");
      }
      const targetHealth = await tx.bunkerPlayerCard.findFirst({
        where: { roomId, playerId: targetPlayerId, card: { categoryCode: "HEALTH" } },
      });
      if (targetHealth) {
        await tx.bunkerPlayerCard.update({
          where: { id: targetHealth.id },
          data: { isRevealed: true },
        });
      }
    } else if (effect === "FORCE_REVEAL_ANY") {
      if (!targetPlayerId) {
        throw new Error("Выберите игрока для вскрытия карты.");
      }
      const hiddenCards = await tx.bunkerPlayerCard.findMany({
        where: {
          roomId,
          playerId: targetPlayerId,
          isRevealed: false,
          card: { categoryCode: { not: "SPECIAL_ACTION" } },
        },
      });
      if (hiddenCards.length > 0) {
        const picked = hiddenCards[Math.floor(Math.random() * hiddenCards.length)];
        await tx.bunkerPlayerCard.update({
          where: { id: picked.id },
          data: { isRevealed: true },
        });
      }
    } else if (effect === "CHANGE_CATASTROPHE") {
      const gs = await tx.gameState.findUnique({ where: { roomId } });
      const allCats = await tx.bunkerCatastrophe.findMany({
        where: {
          ...(gs?.bunkerCatastropheId ? { id: { not: gs.bunkerCatastropheId } } : {}),
          ...(allowAdult ? {} : { isAdult: false }),
        },
      });
      if (allCats.length > 0) {
        const nextCat = allCats[Math.floor(Math.random() * allCats.length)];
        await tx.gameState.update({
          where: { roomId },
          data: { bunkerCatastropheId: nextCat.id },
        });
      }
    } else if (effect === "TRIGGER_EVENT") {
      const gs = await tx.gameState.findUnique({ where: { roomId } });
      shouldTriggerEventRound = gs?.roundNumber ?? 1;
    }

    await tx.bunkerPlayerCard.update({
      where: { id: playerCardId },
      data: { isUsed: true, isRevealed: true },
    });
  });

  if (shouldTriggerEventRound !== null) {
    await triggerBunkerEvent(roomId, shouldTriggerEventRound, allowAdult);
  }
}

export async function resolveBunkerVote(
  roomId: string,
  roundTimerSec: number
): Promise<{
  eliminatedNickname: string | null;
  phaseChanged: boolean;
  nextPhaseCode: string | null;
}> {
  const gs = await prisma.gameState.findUnique({ where: { roomId } });
  if (!gs || (gs.phaseCode !== "BUNKER_VOTE" && gs.phaseCode !== "BUNKER_TIEBREAK")) {
    return { eliminatedNickname: null, phaseChanged: false, nextPhaseCode: null };
  }

  const voteStage = gs.phaseCode === "BUNKER_TIEBREAK" ? 2 : 1;
  const alivePlayers = await prisma.sessionPlayer.findMany({
    where: { roomId, isAlive: true },
    orderBy: { seatOrder: "asc" },
  });
  const currentVotes = await prisma.vote.findMany({
    where: { roomId, roundNumber: gs.roundNumber, voteStage },
  });

  if (currentVotes.length === 0) {
    const nextRound = gs.roundNumber + 1;
    await prisma.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "BUNKER_REVEAL",
        roundNumber: nextRound,
        activePlayerId: alivePlayers[0]?.id ?? null,
        phaseEndsAt: new Date(Date.now() + roundTimerSec * 1000),
        winnerSummary: "Время голосования вышло — никто не проголосовал, все остались за столом.",
      },
    });

    const room = await prisma.room.findUnique({ where: { id: roomId } });
    if (room && room.subModeCode === "BUNKER_HARDCORE") {
      await triggerBunkerEvent(roomId, nextRound, room.allowAdult);
    }

    return { eliminatedNickname: null, phaseChanged: true, nextPhaseCode: "BUNKER_REVEAL" };
  }

  const tally = tallyBunkerVotes(currentVotes);

  if (tally.tiedCandidateIds.length > 1 && voteStage === 1) {
    await prisma.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "BUNKER_TIEBREAK",
        phaseEndsAt: new Date(Date.now() + BUNKER_VOTE_DURATION_SEC * 1000),
      },
    });
    return { eliminatedNickname: null, phaseChanged: true, nextPhaseCode: "BUNKER_TIEBREAK" };
  }

  // Eliminate top candidate (or first tied if second tiebreak still tied)
  const eliminatedId =
    tally.eliminatedPlayerId ?? tally.tiedCandidateIds[0] ?? alivePlayers[0].id;

  const eliminated = await prisma.sessionPlayer.update({
    where: { id: eliminatedId },
    data: { isAlive: false },
  });

  const remainingAlive = alivePlayers.filter((p) => p.id !== eliminatedId);
  const slotsTotal = gs.bunkerSlotsTotal ?? Math.max(1, Math.floor(alivePlayers.length / 2));

  if (remainingAlive.length <= slotsTotal) {
    // Final verdict
    const survivorCards = await prisma.bunkerPlayerCard.findMany({
      where: { roomId, playerId: { in: remainingAlive.map((p) => p.id) } },
      include: { card: true },
    });
    const utilitySum = survivorCards.reduce((sum, c) => sum + c.card.utilityScore, 0);
    const cat = gs.bunkerCatastropheId
      ? await prisma.bunkerCatastrophe.findUnique({ where: { id: gs.bunkerCatastropheId } })
      : null;

    const verdict = evaluateBunkerSurvival(
      utilitySum,
      remainingAlive.length,
      cat?.severity ?? 15
    );

    await prisma.room.update({
      where: { id: roomId },
      data: { statusCode: "FINISHED" },
    });
    await prisma.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "BUNKER_RESULT",
        activePlayerId: null,
        phaseEndsAt: null,
        winnerSummary: verdict.summary,
      },
    });
    return {
      eliminatedNickname: eliminated.nickname,
      phaseChanged: true,
      nextPhaseCode: "BUNKER_RESULT",
    };
  }

  // Next round
  const nextRound = gs.roundNumber + 1;
  await prisma.gameState.update({
    where: { roomId },
    data: {
      phaseCode: "BUNKER_REVEAL",
      roundNumber: nextRound,
      activePlayerId: remainingAlive[0].id,
      phaseEndsAt: new Date(Date.now() + roundTimerSec * 1000),
      winnerSummary: `Изгнан: ${eliminated.nickname}`,
    },
  });

  const room = await prisma.room.findUnique({ where: { id: roomId } });
  if (room && room.subModeCode === "BUNKER_HARDCORE") {
    await triggerBunkerEvent(roomId, nextRound, room.allowAdult);
  }

  return {
    eliminatedNickname: eliminated.nickname,
    phaseChanged: true,
    nextPhaseCode: "BUNKER_REVEAL",
  };
}

export async function castBunkerVote(
  roomId: string,
  voterId: string,
  targetPlayerId: string,
  roundTimerSec: number
): Promise<{ eliminatedNickname: string | null; phaseChanged: boolean; expired?: boolean }> {
  const [gs, room] = await Promise.all([
    prisma.gameState.findUnique({ where: { roomId } }),
    prisma.room.findUnique({ where: { id: roomId }, select: { playModeCode: true } }),
  ]);
  if (!gs || (gs.phaseCode !== "BUNKER_VOTE" && gs.phaseCode !== "BUNKER_TIEBREAK")) {
    throw new Error("Сейчас не время голосования.");
  }

  if (
    room?.playModeCode !== "PASS_AND_PLAY" &&
    gs.phaseEndsAt &&
    Date.now() > gs.phaseEndsAt.getTime()
  ) {
    const res = await resolveBunkerVote(roomId, roundTimerSec);
    return {
      eliminatedNickname: res.eliminatedNickname,
      phaseChanged: res.phaseChanged,
      expired: true,
    };
  }

  const voter = await prisma.sessionPlayer.findUnique({ where: { id: voterId } });
  const target = await prisma.sessionPlayer.findUnique({ where: { id: targetPlayerId } });
  if (!voter || !voter.isAlive || !target || !target.isAlive || voterId === targetPlayerId) {
    throw new Error("Некорректный выбор цели для голосования.");
  }

  const voteStage = gs.phaseCode === "BUNKER_TIEBREAK" ? 2 : 1;

  if (voteStage === 2) {
    const stage1Votes = await prisma.vote.findMany({
      where: { roomId, roundNumber: gs.roundNumber, voteStage: 1 },
    });
    const stage1Tally = tallyBunkerVotes(stage1Votes);
    if (!stage1Tally.tiedCandidateIds.includes(targetPlayerId)) {
      throw new Error("В переголосовании можно выбирать только среди спорных кандидатов.");
    }
  }

  await prisma.vote.upsert({
    where: {
      roomId_roundNumber_voteStage_voterPlayerId: {
        roomId,
        roundNumber: gs.roundNumber,
        voteStage,
        voterPlayerId: voterId,
      },
    },
    update: { targetPlayerId },
    create: {
      roomId,
      roundNumber: gs.roundNumber,
      voteStage,
      voterPlayerId: voterId,
      targetPlayerId,
    },
  });

  const aliveCount = await prisma.sessionPlayer.count({
    where: { roomId, isAlive: true },
  });

  const voteCount = await prisma.vote.count({
    where: { roomId, roundNumber: gs.roundNumber, voteStage },
  });

  if (voteCount < aliveCount) {
    return { eliminatedNickname: null, phaseChanged: false, expired: false };
  }

  const res = await resolveBunkerVote(roomId, roundTimerSec);
  return {
    eliminatedNickname: res.eliminatedNickname,
    phaseChanged: res.phaseChanged,
    expired: false,
  };
}
