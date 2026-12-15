import { prisma } from "@/lib/prisma";
import { normalizeWord, shuffleArray } from "./helpers";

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

export async function startEmpireGame(roomId: string) {
  const players = await prisma.sessionPlayer.findMany({
    where: { roomId },
    orderBy: { seatOrder: "asc" },
  });

  if (players.length < 3) {
    throw new Error("Для игры «Империя» нужно минимум 3 игрока.");
  }

  const existingGs = await prisma.gameState.findUnique({ where: { roomId } });
  let themeId = existingGs?.empireThemeId ?? null;
  if (!themeId && !existingGs?.empireCustomTheme) {
    const firstTheme = await prisma.empireTheme.findFirst({ orderBy: { id: "asc" } });
    themeId = firstTheme?.id ?? null;
  }

  await prisma.$transaction(async (tx) => {
    await tx.empireSubmission.deleteMany({ where: { roomId } });
    await tx.empireAllegiance.deleteMany({ where: { roomId } });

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

export async function submitEmpireWord(
  roomId: string,
  playerId: string,
  rawWord: string,
  roundTimerSec: number
) {
  const gs = await prisma.gameState.findUnique({ where: { roomId } });
  if (!gs || gs.phaseCode !== "EMPIRE_SUBMIT") {
    throw new Error("Приём слов сейчас закрыт.");
  }

  const wordDisplay = rawWord.trim();
  if (wordDisplay.length < 2 || wordDisplay.length > 80) {
    throw new Error("Слово или персонаж должно быть длиной от 2 до 80 символов.");
  }

  const wordNormalized = normalizeWord(wordDisplay);

  const duplicate = await prisma.empireSubmission.findFirst({
    where: {
      roomId,
      wordNormalized,
      playerId: { not: playerId },
    },
  });

  if (duplicate) {
    throw new Error("Кто-то уже загадал это слово! Выберите другое.");
  }

  await prisma.empireSubmission.upsert({
    where: { playerId },
    update: { wordDisplay, wordNormalized },
    create: {
      roomId,
      playerId,
      wordDisplay,
      wordNormalized,
    },
  });

  const playerCount = await prisma.sessionPlayer.count({ where: { roomId } });
  const subCount = await prisma.empireSubmission.count({ where: { roomId } });

  if (subCount >= playerCount) {
    // Shuffle submissions for Memorize phase
    const subs = await prisma.empireSubmission.findMany({ where: { roomId } });
    const shuffled = shuffleArray(subs);

    await prisma.$transaction(async (tx) => {
      for (let i = 0; i < shuffled.length; i++) {
        await tx.empireSubmission.update({
          where: { id: shuffled[i].id },
          data: { displayOrder: i + 1 },
        });
      }

      const memorizeSec = Math.min(Math.max(roundTimerSec, 30), 60);
      await tx.gameState.update({
        where: { roomId },
        data: {
          phaseCode: "EMPIRE_MEMORIZE",
          phaseEndsAt: new Date(Date.now() + memorizeSec * 1000),
          winnerSummary: null,
        },
      });
    });
  }
}

export async function beginEmpireGuessPhase(roomId: string) {
  const gs = await prisma.gameState.findUnique({ where: { roomId } });
  if (!gs || gs.phaseCode !== "EMPIRE_MEMORIZE") return;

  const players = await prisma.sessionPlayer.findMany({
    where: { roomId },
    orderBy: { seatOrder: "asc" },
  });

  await prisma.gameState.update({
    where: { roomId },
    data: {
      phaseCode: "EMPIRE_GUESS",
      activePlayerId: players[0]?.id ?? null,
      phaseEndsAt: null,
    },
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

  const targetSub = await prisma.empireSubmission.findUnique({
    where: { playerId: targetPlayerId },
  });
  const targetPlayer = await prisma.sessionPlayer.findUnique({
    where: { id: targetPlayerId },
  });
  const guesserPlayer = await prisma.sessionPlayer.findUnique({
    where: { id: guesserId },
  });

  if (!targetSub || !targetPlayer || !guesserPlayer) {
    throw new Error("Цель не найдена.");
  }

  const isCorrect = targetSub.wordNormalized === normalizeWord(guessedWord);

  if (!isCorrect) {
    const nextTurnPlayerId = targetEmperor;
    const nextPlayer = await prisma.sessionPlayer.findUnique({
      where: { id: nextTurnPlayerId },
    });
    const note = `${guesserPlayer.nickname} ошибся(лась), пытаясь угадать ${targetPlayer.nickname}. Ход переходит к ${nextPlayer?.nickname ?? "сопернику"}.`;

    await prisma.gameState.update({
      where: { roomId },
      data: {
        activePlayerId: nextTurnPlayerId,
        winnerSummary: note,
      },
    });
    return { correct: false, message: note };
  }

  // Correct guess! Absorb target and all their vassals
  const updatedMap = absorbEmpireAllegiance(allegiances, myEmperor, targetPlayerId);
  const uniqueEmperors = new Set(Object.values(updatedMap));

  await prisma.$transaction(async (tx) => {
    await tx.empireSubmission.update({
      where: { id: targetSub.id },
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
          winnerSummary: `${guesserPlayer.nickname} угадал(а) «${targetSub.wordDisplay}» и присоединил(а) ${targetPlayer.nickname} к своей Империи!`,
        },
      });
    }
  });

  return {
    correct: true,
    message: `Угадано! ${targetPlayer.nickname} вступает в вашу Империю.`,
  };
}
