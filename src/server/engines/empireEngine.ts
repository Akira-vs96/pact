import { prisma } from "@/lib/prisma";
import { normalizeWord, shuffleArray } from "./helpers";
import {
  getUsedEmpireBotWords,
  recordUsedEmpireBotWords,
  resetUsedEmpireBotWords,
} from "../roomPresence";

/**
 * Pure helper to transfer a target player and all their vassals to the conquering Emperor.
 */
export function absorbEmpireAllegiance(
  allegiances: Record<string, string>,
  conquerorEmperorId: string,
  targetPlayerId: string
): Record<string, string> {
  const targetEmperorId = allegiances[targetPlayerId] ?? targetPlayerId;
  const next: Record<string, string> = { ...allegiances };
  for (const [playerId, empId] of Object.entries(next)) {
    if (empId === targetEmperorId) {
      next[playerId] = conquerorEmperorId;
    }
  }
  return next;
}

export function getEmpireWordsPerPlayer(_subModeCode?: string | null): number {
  return 1;
}

/**
 * Pure helper to randomly select up to `requestedCount` unique bot decoy words
 * from a pre-filtered pool without duplicates, avoiding previously used words
 * until the pool is exhausted.
 */
export function selectEmpireBotWords(
  pool: readonly { wordDisplay: string; wordNormalized: string }[],
  existingNormalizedWords: ReadonlySet<string>,
  requestedCount: number,
  previouslyUsedNormalizedWords?: ReadonlySet<string>
): { wordDisplay: string; wordNormalized: string }[] {
  if (requestedCount <= 0 || pool.length === 0) return [];

  const seen = new Set<string>(existingNormalizedWords);
  const fresh: { wordDisplay: string; wordNormalized: string }[] = [];
  const reused: { wordDisplay: string; wordNormalized: string }[] = [];

  for (const item of pool) {
    if (seen.has(item.wordNormalized)) continue;
    seen.add(item.wordNormalized);
    const entry = {
      wordDisplay: item.wordDisplay,
      wordNormalized: item.wordNormalized,
    };
    if (previouslyUsedNormalizedWords?.has(item.wordNormalized)) {
      reused.push(entry);
    } else {
      fresh.push(entry);
    }
  }

  const picked = shuffleArray(fresh).slice(0, requestedCount);
  if (picked.length < requestedCount && reused.length > 0) {
    const needed = requestedCount - picked.length;
    picked.push(...shuffleArray(reused).slice(0, needed));
  }
  return picked;
}

/**
 * Pure helper to promote a vassal when an Emperor is kicked during an Empire match.
 */
export function reassignEmpireVassalsOnKick(
  allegiances: Record<string, string>,
  kickedPlayerId: string,
  orderedRemainingPlayerIds: string[]
): { nextAllegiances: Record<string, string>; promotedEmperorId: string | null } {
  const nextAllegiances: Record<string, string> = { ...allegiances };
  delete nextAllegiances[kickedPlayerId];

  const vassals = orderedRemainingPlayerIds.filter(
    (pid) => pid !== kickedPlayerId && nextAllegiances[pid] === kickedPlayerId
  );

  if (vassals.length === 0) {
    return { nextAllegiances, promotedEmperorId: null };
  }

  const promotedEmperorId = vassals[0];
  for (const vid of vassals) {
    nextAllegiances[vid] = promotedEmperorId;
  }
  return { nextAllegiances, promotedEmperorId };
}

export async function startEmpireGame(roomId: string) {
  const room = await prisma.room.findUnique({ where: { id: roomId } });
  if (!room) throw new Error("Комната не найдена.");

  const players = await prisma.sessionPlayer.findMany({
    where: { roomId },
    orderBy: { seatOrder: "asc" },
  });

  if (players.length < 3) {
    throw new Error("Для игры «Империя» нужно минимум 3 игрока.");
  }

  const existingGs = await prisma.gameState.findUnique({ where: { roomId } });
  let themeId = existingGs?.empireThemeId ?? null;
  if (themeId && !room.allowAdult) {
    const selectedTheme = await prisma.empireTheme.findUnique({ where: { id: themeId } });
    if (selectedTheme?.isAdult) {
      themeId = null;
    }
  }
  if (!themeId && !existingGs?.empireCustomTheme) {
    const firstTheme = await prisma.empireTheme.findFirst({
      where: room.allowAdult ? undefined : { isAdult: false },
      orderBy: { id: "asc" },
    });
    themeId = firstTheme?.id ?? null;
  }

  await prisma.$transaction(async (tx) => {
    await tx.empireSubmission.deleteMany({ where: { roomId } });
    await tx.empireAllegiance.deleteMany({ where: { roomId } });
    await tx.empireRewatchVote.deleteMany({ where: { roomId } });

    await tx.sessionPlayer.updateMany({
      where: { roomId },
      data: { isAlive: true },
    });

    // Initially every player is their own Emperor
    await tx.empireAllegiance.createMany({
      data: players.map((p) => ({
        playerId: p.id,
        roomId,
        emperorPlayerId: p.id,
      })),
    });

    await tx.room.update({
      where: { id: roomId },
      data: { statusCode: "IN_PROGRESS", lastActivityAt: new Date() },
    });

    await tx.gameState.upsert({
      where: { roomId },
      update: {
        phaseCode: "EMPIRE_SUBMIT",
        roundNumber: 1,
        activePlayerId: players[0].id,
        phaseEndsAt: null,
        empireThemeId: themeId,
        empireRewatchCount: 0,
        empireRewatchActive: false,
        empireFlashEndsAt: null,
        winnerSummary: null,
      },
      create: {
        roomId,
        phaseCode: "EMPIRE_SUBMIT",
        roundNumber: 1,
        activePlayerId: players[0].id,
        empireThemeId: themeId,
      },
    });
  });
}

async function finalizeEmpireSubmissionsIfReady(roomId: string): Promise<boolean> {
  const [room, gs] = await Promise.all([
    prisma.room.findUnique({ where: { id: roomId } }),
    prisma.gameState.findUnique({ where: { roomId } }),
  ]);
  if (!room || !gs || gs.phaseCode !== "EMPIRE_SUBMIT") return false;

  const wordsPerPlayer = getEmpireWordsPerPlayer(room.subModeCode);
  const playerCount = await prisma.sessionPlayer.count({ where: { roomId } });
  const totalRequired = playerCount * wordsPerPlayer;
  const subCount = await prisma.empireSubmission.count({ where: { roomId, isBot: false } });

  if (subCount < totalRequired) {
    return false;
  }

  // Inject bot decoy words if configured
  if (room.botWordsCount > 0) {
    const existingNorms = new Set(
      (await prisma.empireSubmission.findMany({ where: { roomId }, select: { wordNormalized: true } })).map(
        (s) => s.wordNormalized
      )
    );

    const adultFilter = room.allowAdult ? {} : { isAdult: false };
    const hasCustomTheme = Boolean(gs.empireCustomTheme && gs.empireCustomTheme.trim().length > 0);
    const pool =
      !hasCustomTheme && gs.empireThemeId != null
        ? await prisma.empireBotWord.findMany({
            where: { themeId: gs.empireThemeId, ...adultFilter },
            select: { wordDisplay: true, wordNormalized: true },
          })
        : await prisma.empireBotWord.findMany({
            where: { themeId: null, ...adultFilter },
            select: { wordDisplay: true, wordNormalized: true },
          });

    const previouslyUsed = getUsedEmpireBotWords(roomId);
    const availableFreshCount = pool.filter(
      (item) => !existingNorms.has(item.wordNormalized) && !previouslyUsed.has(item.wordNormalized)
    ).length;

    const picked = selectEmpireBotWords(pool, existingNorms, room.botWordsCount, previouslyUsed);
    if (availableFreshCount < room.botWordsCount && pool.length > 0) {
      resetUsedEmpireBotWords(roomId);
    }
    recordUsedEmpireBotWords(
      roomId,
      picked.map((cand) => cand.wordNormalized)
    );

    const botRows = picked.map((cand) => ({
      roomId,
      playerId: null,
      wordDisplay: cand.wordDisplay,
      wordNormalized: cand.wordNormalized,
      isBot: true,
    }));

    if (botRows.length > 0) {
      await prisma.empireSubmission.createMany({ data: botRows });
    }
  }

  // Shuffle all submissions and enter 5-second countdown
  const subs = await prisma.empireSubmission.findMany({ where: { roomId } });
  const shuffled = shuffleArray(subs);

  await prisma.$transaction(async (tx) => {
    for (let i = 0; i < shuffled.length; i++) {
      await tx.empireSubmission.update({
        where: { id: shuffled[i].id },
        data: { displayOrder: i + 1 },
      });
    }

    await tx.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "EMPIRE_COUNTDOWN",
        phaseEndsAt: new Date(Date.now() + 5 * 1000),
        empireFlashEndsAt: null,
        winnerSummary: null,
      },
    });
  });

  return true;
}

export async function submitEmpireWord(
  roomId: string,
  playerId: string,
  rawWord: string
): Promise<{ allSubmitted: boolean }> {
  const room = await prisma.room.findUnique({ where: { id: roomId } });
  const gs = await prisma.gameState.findUnique({ where: { roomId } });
  if (!room || !gs || gs.phaseCode !== "EMPIRE_SUBMIT") {
    throw new Error("Приём слов сейчас закрыт.");
  }

  const wordDisplay = rawWord.trim();
  if (wordDisplay.length < 2 || wordDisplay.length > 80) {
    throw new Error("Слово или персонаж должно быть длиной от 2 до 80 символов.");
  }

  const wordNormalized = normalizeWord(wordDisplay);
  const wordsPerPlayer = getEmpireWordsPerPlayer(room.subModeCode);

  const myExisting = await prisma.empireSubmission.findMany({
    where: { roomId, playerId, isBot: false },
  });

  if (myExisting.length >= wordsPerPlayer) {
    throw new Error("Вы уже загадали все свои слова.");
  }

  const duplicate = await prisma.empireSubmission.findFirst({
    where: { roomId, wordNormalized },
  });

  if (duplicate) {
    throw new Error("Такое слово уже есть в списке! Выберите другое.");
  }

  await prisma.empireSubmission.create({
    data: {
      roomId,
      playerId,
      wordDisplay,
      wordNormalized,
      isBot: false,
    },
  });

  const allSubmitted = await finalizeEmpireSubmissionsIfReady(roomId);
  return { allSubmitted };
}

export async function advanceEmpireFromCountdown(roomId: string): Promise<number | null> {
  const room = await prisma.room.findUnique({ where: { id: roomId } });
  const gs = await prisma.gameState.findUnique({ where: { roomId } });
  if (!room || !gs || gs.phaseCode !== "EMPIRE_COUNTDOWN") return null;

  const flashSec = Math.min(Math.max(room.revealDurationSec || 7, 5), 10);
  const flashEndsAt = new Date(Date.now() + flashSec * 1000);

  await prisma.gameState.update({
    where: { roomId },
    data: {
      phaseCode: "EMPIRE_MEMORIZE",
      phaseEndsAt: flashEndsAt,
      empireFlashEndsAt: flashEndsAt,
    },
  });

  return flashSec;
}

export async function finishEmpireFlash(roomId: string) {
  const room = await prisma.room.findUnique({ where: { id: roomId } });
  const gs = await prisma.gameState.findUnique({ where: { roomId } });
  if (!room || !gs) return;
  if (gs.phaseCode !== "EMPIRE_MEMORIZE" && gs.phaseCode !== "EMPIRE_LIVE_PLAY") return;

  const players = await prisma.sessionPlayer.findMany({
    where: { roomId },
    orderBy: { seatOrder: "asc" },
  });

  if (room.subModeCode === "EMPIRE_FLASH") {
    await prisma.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "EMPIRE_LIVE_PLAY",
        phaseEndsAt: null,
        empireFlashEndsAt: null,
        empireRewatchActive: false,
      },
    });
  } else {
    await prisma.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "EMPIRE_GUESS",
        activePlayerId: gs.activePlayerId ?? players[0]?.id ?? null,
        phaseEndsAt: null,
        empireFlashEndsAt: null,
        empireRewatchActive: false,
      },
    });
  }
}

export async function requestEmpireRewatch(roomId: string, playerId: string) {
  const gs = await prisma.gameState.findUnique({ where: { roomId } });
  if (!gs || gs.phaseCode !== "EMPIRE_LIVE_PLAY") {
    throw new Error("Повторный просмотр доступен только во время живой игры.");
  }
  if (gs.empireRewatchActive) {
    throw new Error("Голосование уже идёт.");
  }
  if (gs.empireFlashEndsAt && gs.empireFlashEndsAt.getTime() > Date.now()) {
    throw new Error("Список уже открыт на экранах.");
  }

  const nextReq = gs.empireRewatchCount + 1;
  await prisma.$transaction(async (tx) => {
    await tx.gameState.update({
      where: { roomId },
      data: {
        empireRewatchCount: nextReq,
        empireRewatchActive: true,
      },
    });

    await tx.empireRewatchVote.upsert({
      where: {
        roomId_requestNumber_voterPlayerId: {
          roomId,
          requestNumber: nextReq,
          voterPlayerId: playerId,
        },
      },
      update: { voteYes: true },
      create: {
        roomId,
        requestNumber: nextReq,
        voterPlayerId: playerId,
        voteYes: true,
      },
    });
  });
}

export async function voteEmpireRewatch(
  roomId: string,
  playerId: string,
  voteYes: boolean
): Promise<{ approved: boolean; finished: boolean }> {
  const gs = await prisma.gameState.findUnique({ where: { roomId } });
  if (!gs || gs.phaseCode !== "EMPIRE_LIVE_PLAY" || !gs.empireRewatchActive) {
    throw new Error("Сейчас нет активного голосования за просмотр.");
  }

  const reqNum = gs.empireRewatchCount;
  await prisma.empireRewatchVote.upsert({
    where: {
      roomId_requestNumber_voterPlayerId: {
        roomId,
        requestNumber: reqNum,
        voterPlayerId: playerId,
      },
    },
    update: { voteYes },
    create: {
      roomId,
      requestNumber: reqNum,
      voterPlayerId: playerId,
      voteYes,
    },
  });

  const totalPlayers = await prisma.sessionPlayer.count({ where: { roomId } });
  const votes = await prisma.empireRewatchVote.findMany({
    where: { roomId, requestNumber: reqNum },
  });

  const yesCount = votes.filter((v) => v.voteYes).length;
  const noCount = votes.filter((v) => !v.voteYes).length;
  const majority = Math.floor(totalPlayers / 2) + 1;

  if (yesCount >= majority) {
    const flashEndsAt = new Date(Date.now() + 5 * 1000);
    await prisma.gameState.update({
      where: { roomId },
      data: {
        empireRewatchActive: false,
        empireFlashEndsAt: flashEndsAt,
        phaseEndsAt: flashEndsAt,
        winnerSummary: "Большинство «За» — список снова открыт на 5 секунд!",
      },
    });
    return { approved: true, finished: true };
  }

  if (noCount > totalPlayers - majority || votes.length >= totalPlayers) {
    await prisma.gameState.update({
      where: { roomId },
      data: {
        empireRewatchActive: false,
        winnerSummary: "Повторный просмотр отклонён — игра продолжается по памяти!",
      },
    });
    return { approved: false, finished: true };
  }

  return { approved: false, finished: false };
}

export async function finishEmpireLiveGame(roomId: string) {
  await prisma.$transaction(async (tx) => {
    await tx.room.update({
      where: { id: roomId },
      data: { statusCode: "FINISHED" },
    });
    await tx.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "EMPIRE_RESULT",
        phaseEndsAt: null,
        empireFlashEndsAt: null,
        empireRewatchActive: false,
        winnerSummary: "Живая партия «Империя» завершена! Все загаданные слова и приманки открыты.",
      },
    });
  });
}

export async function guessEmpireWord(
  roomId: string,
  guesserId: string,
  targetPlayerId: string,
  guessedWord: string
): Promise<{ correct: boolean; message: string }> {
  const gs = await prisma.gameState.findUnique({ where: { roomId } });
  if (!gs || gs.phaseCode !== "EMPIRE_GUESS") {
    throw new Error("Сейчас не фаза угадывания.");
  }
  if (gs.activePlayerId !== guesserId) {
    throw new Error("Сейчас ходит другой Император.");
  }
  if (guesserId === targetPlayerId) {
    throw new Error("Нельзя угадывать собственное слово.");
  }

  const allegiancesRows = await prisma.empireAllegiance.findMany({ where: { roomId } });
  const allegiances: Record<string, string> = {};
  for (const row of allegiancesRows) {
    allegiances[row.playerId] = row.emperorPlayerId;
  }

  const myEmperor = allegiances[guesserId] ?? guesserId;
  const targetEmperor = allegiances[targetPlayerId] ?? targetPlayerId;

  if (myEmperor === targetEmperor) {
    throw new Error("Этот игрок уже в вашей Империи!");
  }

  const targetSubs = await prisma.empireSubmission.findMany({
    where: { roomId, playerId: targetPlayerId, isBot: false },
  });
  const targetPlayer = await prisma.sessionPlayer.findUnique({
    where: { id: targetPlayerId },
  });
  const guesserPlayer = await prisma.sessionPlayer.findUnique({
    where: { id: guesserId },
  });

  if (targetSubs.length === 0 || !targetPlayer || !guesserPlayer) {
    throw new Error("Цель не найдена.");
  }
  if (targetSubs.every((s) => s.isGuessed)) {
    throw new Error("Слово этого игрока уже угадано!");
  }

  const normalizedGuess = normalizeWord(guessedWord);
  const matchedSub = targetSubs.find(
    (s) => !s.isGuessed && s.wordNormalized === normalizedGuess
  );

  if (!matchedSub) {
    const nextTurnPlayerId = targetEmperor;
    const nextPlayer = await prisma.sessionPlayer.findUnique({
      where: { id: nextTurnPlayerId },
    });
    const note = `Промах! ${guesserPlayer.nickname} не угадал(а) слово ${targetPlayer.nickname}. Ход переходит к ${nextPlayer?.nickname ?? "сопернику"}.`;

    await prisma.gameState.update({
      where: { roomId },
      data: {
        activePlayerId: nextTurnPlayerId,
        winnerSummary: note,
      },
    });
    return { correct: false, message: note };
  }

  const remainingForTarget = targetSubs.filter(
    (s) => !s.isGuessed && s.id !== matchedSub.id
  ).length;

  if (remainingForTarget > 0) {
    await prisma.empireSubmission.update({
      where: { id: matchedSub.id },
      data: { isGuessed: true },
    });
    const note = `${guesserPlayer.nickname} угадал(а) одно из слов ${targetPlayer.nickname} («${matchedSub.wordDisplay}»)! Осталось ещё ${remainingForTarget}.`;
    await prisma.gameState.update({
      where: { roomId },
      data: { winnerSummary: note },
    });
    return { correct: true, message: note };
  }

  // All words for target guessed -> absorb target and all their vassals!
  const updatedMap = absorbEmpireAllegiance(allegiances, myEmperor, targetPlayerId);
  const uniqueEmperors = new Set(Object.values(updatedMap));

  await prisma.$transaction(async (tx) => {
    await tx.empireSubmission.update({
      where: { id: matchedSub.id },
      data: { isGuessed: true },
    });

    await tx.empireAllegiance.updateMany({
      where: { roomId, emperorPlayerId: targetEmperor },
      data: { emperorPlayerId: myEmperor },
    });

    if (uniqueEmperors.size <= 1) {
      await tx.room.update({
        where: { id: roomId },
        data: { statusCode: "FINISHED" },
      });
      await tx.gameState.update({
        where: { roomId },
        data: {
          phaseCode: "EMPIRE_RESULT",
          activePlayerId: myEmperor,
          winnerSummary: `Да здравствует Император ${guesserPlayer.nickname}! Все игроки объединены под одним знаменем.`,
        },
      });
    } else {
      await tx.gameState.update({
        where: { roomId },
        data: {
          activePlayerId: myEmperor,
          winnerSummary: `${guesserPlayer.nickname} угадал(а) слово ${targetPlayer.nickname} («${matchedSub.wordDisplay}») и присоединил(а) его Империю!`,
        },
      });
    }
  });

  return {
    correct: true,
    message: `Угадано! ${targetPlayer.nickname} вступает в вашу Империю.`,
  };
}

/**
 * Safely removes a player kicked by the host during an active Empire match.
 * Reassigns vassals if an Emperor is kicked, resolves submit/rewatch votes, and finishes if <= 1 empire remains.
 */
export async function handleEmpirePlayerKicked(
  roomId: string,
  targetPlayerId: string
): Promise<{
  phaseChanged: boolean;
  nextPhaseCode: string | null;
  startEmpireFlow?: boolean;
  startRewatchHide?: boolean;
  note: string;
}> {
  const [gs, target, allPlayers, allegiancesRows] = await Promise.all([
    prisma.gameState.findUnique({ where: { roomId } }),
    prisma.sessionPlayer.findUnique({ where: { id: targetPlayerId } }),
    prisma.sessionPlayer.findMany({ where: { roomId }, orderBy: { seatOrder: "asc" } }),
    prisma.empireAllegiance.findMany({ where: { roomId } }),
  ]);

  if (!target) {
    return {
      phaseChanged: false,
      nextPhaseCode: gs?.phaseCode ?? null,
      note: "Игрок уже покинул комнату.",
    };
  }

  const allegiancesMap: Record<string, string> = {};
  for (const row of allegiancesRows) {
    allegiancesMap[row.playerId] = row.emperorPlayerId;
  }

  const remainingOrderedIds = allPlayers
    .filter((p) => p.id !== targetPlayerId)
    .map((p) => p.id);

  const { promotedEmperorId } = reassignEmpireVassalsOnKick(
    allegiancesMap,
    targetPlayerId,
    remainingOrderedIds
  );

  await prisma.$transaction(async (tx) => {
    if (promotedEmperorId) {
      await tx.empireAllegiance.updateMany({
        where: {
          roomId,
          emperorPlayerId: targetPlayerId,
          playerId: { not: targetPlayerId },
        },
        data: { emperorPlayerId: promotedEmperorId },
      });
    }
    await tx.sessionPlayer.delete({ where: { id: targetPlayerId } });
  });

  if (!gs || gs.phaseCode === "EMPIRE_RESULT") {
    return {
      phaseChanged: false,
      nextPhaseCode: gs?.phaseCode ?? null,
      note: `Игрок ${target.nickname} исключён хостом.`,
    };
  }

  const [remainingPlayers, remainingAllegiances] = await Promise.all([
    prisma.sessionPlayer.findMany({ where: { roomId }, orderBy: { seatOrder: "asc" } }),
    prisma.empireAllegiance.findMany({ where: { roomId } }),
  ]);

  const baseNote = `Игрок ${target.nickname} исключён хостом.`;

  if (remainingPlayers.length < 2) {
    const summary = `${baseNote} Осталось слишком мало игроков — партия завершена.`;
    await prisma.room.update({ where: { id: roomId }, data: { statusCode: "FINISHED" } });
    await prisma.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "EMPIRE_RESULT",
        activePlayerId: remainingPlayers[0]?.id ?? null,
        phaseEndsAt: null,
        empireFlashEndsAt: null,
        empireRewatchActive: false,
        winnerSummary: summary,
      },
    });
    return { phaseChanged: true, nextPhaseCode: "EMPIRE_RESULT", note: summary };
  }

  if (gs.phaseCode === "EMPIRE_SUBMIT") {
    const allSubmitted = await finalizeEmpireSubmissionsIfReady(roomId);
    if (allSubmitted) {
      return {
        phaseChanged: true,
        nextPhaseCode: "EMPIRE_COUNTDOWN",
        startEmpireFlow: true,
        note: `${baseNote} Все оставшиеся слова собраны!`,
      };
    }
    return { phaseChanged: false, nextPhaseCode: "EMPIRE_SUBMIT", note: baseNote };
  }

  if (gs.phaseCode === "EMPIRE_LIVE_PLAY" && gs.empireRewatchActive) {
    const votes = await prisma.empireRewatchVote.findMany({
      where: { roomId, requestNumber: gs.empireRewatchCount },
    });
    const totalPlayers = remainingPlayers.length;
    const yesCount = votes.filter((v) => v.voteYes).length;
    const noCount = votes.filter((v) => !v.voteYes).length;
    const majority = Math.floor(totalPlayers / 2) + 1;

    if (yesCount >= majority) {
      const flashEndsAt = new Date(Date.now() + 5 * 1000);
      await prisma.gameState.update({
        where: { roomId },
        data: {
          empireRewatchActive: false,
          empireFlashEndsAt: flashEndsAt,
          phaseEndsAt: flashEndsAt,
          winnerSummary: `${baseNote} Большинство «За» — список снова открыт на 5 секунд!`,
        },
      });
      return {
        phaseChanged: false,
        nextPhaseCode: "EMPIRE_LIVE_PLAY",
        startRewatchHide: true,
        note: `${baseNote} Список открыт на 5 секунд!`,
      };
    }

    if (noCount > totalPlayers - majority || votes.length >= totalPlayers) {
      await prisma.gameState.update({
        where: { roomId },
        data: {
          empireRewatchActive: false,
          winnerSummary: `${baseNote} Повторный просмотр отклонён — игра продолжается по памяти!`,
        },
      });
    }
    return { phaseChanged: false, nextPhaseCode: "EMPIRE_LIVE_PLAY", note: baseNote };
  }

  if (gs.phaseCode === "EMPIRE_GUESS") {
    const remMap: Record<string, string> = {};
    for (const row of remainingAllegiances) {
      remMap[row.playerId] = row.emperorPlayerId;
    }
    const uniqueEmperors = Array.from(new Set(Object.values(remMap)));

    if (uniqueEmperors.length <= 1) {
      const winnerId = uniqueEmperors[0] ?? remainingPlayers[0].id;
      const winner = remainingPlayers.find((p) => p.id === winnerId) ?? remainingPlayers[0];
      const summary = `${baseNote} Да здравствует Император ${winner.nickname}!`;
      await prisma.room.update({ where: { id: roomId }, data: { statusCode: "FINISHED" } });
      await prisma.gameState.update({
        where: { roomId },
        data: {
          phaseCode: "EMPIRE_RESULT",
          activePlayerId: winner.id,
          phaseEndsAt: null,
          winnerSummary: summary,
        },
      });
      return { phaseChanged: true, nextPhaseCode: "EMPIRE_RESULT", note: summary };
    }

    if (gs.activePlayerId === targetPlayerId) {
      const nextActiveId =
        promotedEmperorId ??
        remainingPlayers.find((p) => (remMap[p.id] ?? p.id) === p.id)?.id ??
        uniqueEmperors[0];
      const nextActivePlayer = remainingPlayers.find((p) => p.id === nextActiveId);
      const note = `${baseNote} Ход переходит к ${nextActivePlayer?.nickname ?? "сопернику"}.`;
      await prisma.gameState.update({
        where: { roomId },
        data: {
          activePlayerId: nextActiveId,
          winnerSummary: note,
        },
      });
      return { phaseChanged: false, nextPhaseCode: "EMPIRE_GUESS", note };
    }
  }

  return { phaseChanged: false, nextPhaseCode: gs.phaseCode, note: baseNote };
}
