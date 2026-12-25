import { prisma } from "@/lib/prisma";
import { shuffleArray } from "./helpers";

export const MAFIA_VOTE_DURATION_SEC = 60;
export const MAFIA_LAST_WORD_DURATION_SEC = 25;

export const NIGHT_ACTIVE_ROLES = [
  "MAFIA",
  "DON",
  "COMMISSIONER",
  "DOCTOR",
  "MANIAC",
  "COURTESAN",
  "STRIPPER",
  "LAWYER",
];

export const ADULT_MAFIA_ROLES = new Set(["COURTESAN", "STRIPPER", "LAWYER", "WEREWOLF"]);

/**
 * Pure helper to pick the next alive player who has not yet completed a night step
 * in PASS_AND_PLAY mode (covers both active roles and sleeping civilians).
 */
export function resolveMafiaNightNextPassViewerId(
  alivePlayerIds: string[],
  actedPlayerIds: Iterable<string>
): string | null {
  if (alivePlayerIds.length === 0) return null;
  const actedSet = new Set(actedPlayerIds);
  return alivePlayerIds.find((id) => !actedSet.has(id)) ?? alivePlayerIds[0] ?? null;
}

/**
 * Pure helper to determine how many night confirmations are required before resolving night.
 * In PASS_AND_PLAY every alive player must confirm (action or sleep) so roles are not leaked.
 */
export function getRequiredMafiaNightSteps(
  playModeCode: string,
  alivePlayers: { id: string; roleCode: string }[]
): number {
  if (playModeCode === "PASS_AND_PLAY") {
    return alivePlayers.length;
  }
  return alivePlayers.filter((p) => NIGHT_ACTIVE_ROLES.includes(p.roleCode)).length;
}

export interface NightActionInput {
  actorPlayerId: string;
  targetPlayerId: string;
  roleCode: string;
}

export interface NightResolution {
  killedPlayerIds: string[];
  savedPlayerIds: string[];
  transformedPlayerIds: string[];
  blockedPlayerIds: string[];
  checkNotes: { actorPlayerId: string; note: string }[];
  morningSummary: string;
}

/**
 * Pure helper to build balanced default Mafia role distribution for a given player count (5-16).
 */
export function getDefaultMafiaConfig(playerCount: number): Record<string, number> {
  if (playerCount <= 5) {
    // 5 players: 1 Mafia, 1 Commissioner, 3 Civilians
    return {
      MAFIA: 1,
      DON: 0,
      COMMISSIONER: 1,
      DOCTOR: 0,
      MANIAC: 0,
      COURTESAN: 0,
      STRIPPER: 0,
      LAWYER: 0,
      WEREWOLF: 0,
    };
  }
  if (playerCount === 6) {
    // 6 players: 1 Mafia, 1 Commissioner, 1 Doctor, 3 Civilians
    return {
      MAFIA: 1,
      DON: 0,
      COMMISSIONER: 1,
      DOCTOR: 1,
      MANIAC: 0,
      COURTESAN: 0,
      STRIPPER: 0,
      LAWYER: 0,
      WEREWOLF: 0,
    };
  }
  if (playerCount <= 8) {
    // 7-8 players: 1 Mafia + 1 Don, 1 Commissioner, 1 Doctor, 3-4 Civilians
    return {
      MAFIA: 1,
      DON: 1,
      COMMISSIONER: 1,
      DOCTOR: 1,
      MANIAC: 0,
      COURTESAN: 0,
      STRIPPER: 0,
      LAWYER: 0,
      WEREWOLF: 0,
    };
  }
  if (playerCount <= 10) {
    // 9-10 players: 2 Mafia + 1 Don, 1 Commissioner, 1 Doctor, 4-5 Civilians
    return {
      MAFIA: 2,
      DON: 1,
      COMMISSIONER: 1,
      DOCTOR: 1,
      MANIAC: 0,
      COURTESAN: 0,
      STRIPPER: 0,
      LAWYER: 0,
      WEREWOLF: 0,
    };
  }
  if (playerCount <= 12) {
    // 11-12 players: 2 Mafia + 1 Don, 1 Commissioner, 1 Doctor, 1 Maniac, 5-6 Civilians
    return {
      MAFIA: 2,
      DON: 1,
      COMMISSIONER: 1,
      DOCTOR: 1,
      MANIAC: 1,
      COURTESAN: 0,
      STRIPPER: 0,
      LAWYER: 0,
      WEREWOLF: 0,
    };
  }
  // 13-16 players: 3 Mafia + 1 Don, 1 Commissioner, 1 Doctor, 1 Maniac, 6-9 Civilians
  return {
    MAFIA: 3,
    DON: 1,
    COMMISSIONER: 1,
    DOCTOR: 1,
    MANIAC: 1,
    COURTESAN: 0,
    STRIPPER: 0,
    LAWYER: 0,
    WEREWOLF: 0,
  };
}

/**
 * Pure helper to resolve night actions deterministically.
 */
export function resolveMafiaNightActions(
  actions: NightActionInput[],
  playerRoles: Record<string, string>,
  playerNicknames: Record<string, string>,
  randomFn: () => number = Math.random
): NightResolution {
  const blockedSet = new Set<string>();
  const checkNotes: { actorPlayerId: string; note: string }[] = [];

  // 1. Blockers act first (COURTESAN, STRIPPER)
  for (const act of actions) {
    if (act.roleCode === "COURTESAN" || act.roleCode === "STRIPPER") {
      blockedSet.add(act.targetPlayerId);
      const targetAction = actions.find(
        (a) => a.actorPlayerId === act.targetPlayerId && NIGHT_ACTIVE_ROLES.includes(a.roleCode)
      );
      if (targetAction) {
        checkNotes.push({
          actorPlayerId: act.targetPlayerId,
          note: "Вас отвлекли этой ночью — ваше действие не сработало.",
        });
      }
    }
  }

  // 2. Lawyer alibi (unless blocked)
  const alibiSet = new Set<string>();
  for (const act of actions) {
    if (act.roleCode === "LAWYER" && !blockedSet.has(act.actorPlayerId)) {
      alibiSet.add(act.targetPlayerId);
    }
  }

  const mafiaVotes: Record<string, number> = {};
  let donTarget: string | null = null;
  let maniacTarget: string | null = null;
  let doctorTarget: string | null = null;

  for (const act of actions) {
    if (blockedSet.has(act.actorPlayerId)) continue;

    if (act.roleCode === "MAFIA" || act.roleCode === "DON") {
      mafiaVotes[act.targetPlayerId] = (mafiaVotes[act.targetPlayerId] ?? 0) + 1;
      if (act.roleCode === "DON") {
        donTarget = act.targetPlayerId;
      }
    } else if (act.roleCode === "MANIAC") {
      maniacTarget = act.targetPlayerId;
    } else if (act.roleCode === "DOCTOR") {
      doctorTarget = act.targetPlayerId;
    } else if (act.roleCode === "COMMISSIONER") {
      const targetRole = playerRoles[act.targetPlayerId];
      const hasAlibi = alibiSet.has(act.targetPlayerId);
      const isMafia =
        !hasAlibi &&
        (targetRole === "MAFIA" || targetRole === "DON" || targetRole === "LAWYER");
      const nick = playerNicknames[act.targetPlayerId] ?? "Игрок";
      checkNotes.push({
        actorPlayerId: act.actorPlayerId,
        note: isMafia
          ? `${nick} — в рядах МАФИИ!`
          : `${nick} — не относится к мафии.`,
      });
    }
  }

  for (const act of actions) {
    if (act.roleCode === "DON" && !blockedSet.has(act.actorPlayerId)) {
      const targetRole = playerRoles[act.targetPlayerId];
      const nick = playerNicknames[act.targetPlayerId] ?? "Игрок";
      checkNotes.push({
        actorPlayerId: act.actorPlayerId,
        note:
          targetRole === "COMMISSIONER"
            ? `${nick} — это КОМИССАР!`
            : `${nick} — не Комиссар.`,
      });
    }
  }

  let mafiaTarget: string | null = null;
  const mafiaEntries = Object.entries(mafiaVotes);
  if (mafiaEntries.length > 0) {
    const maxVotes = Math.max(...mafiaEntries.map(([, c]) => c));
    const topTargets = mafiaEntries.filter(([, c]) => c === maxVotes).map(([id]) => id);
    if (topTargets.length === 1) {
      mafiaTarget = topTargets[0];
    } else if (donTarget && topTargets.includes(donTarget)) {
      mafiaTarget = donTarget;
    } else {
      const idx = Math.floor(randomFn() * topTargets.length);
      mafiaTarget = topTargets[Math.min(Math.max(0, idx), topTargets.length - 1)];
    }
  }

  const killedPlayerIds: string[] = [];
  const savedPlayerIds: string[] = [];
  const transformedPlayerIds: string[] = [];

  // Process Mafia attack (Doctor save takes priority; otherwise Werewolf transforms instead of dying)
  if (mafiaTarget) {
    const targetRole = playerRoles[mafiaTarget];
    if (doctorTarget && doctorTarget === mafiaTarget) {
      savedPlayerIds.push(mafiaTarget);
    } else if (targetRole === "WEREWOLF") {
      transformedPlayerIds.push(mafiaTarget);
      checkNotes.push({
        actorPlayerId: mafiaTarget,
        note: "Мафия напала на вас — вы обратились и теперь играете за клан Мафии!",
      });
    } else {
      killedPlayerIds.push(mafiaTarget);
    }
  }

  // Process Maniac attack
  if (maniacTarget && !killedPlayerIds.includes(maniacTarget)) {
    if (doctorTarget && doctorTarget === maniacTarget) {
      if (!savedPlayerIds.includes(maniacTarget)) {
        savedPlayerIds.push(maniacTarget);
      }
    } else {
      killedPlayerIds.push(maniacTarget);
    }
  }

  let morningSummary = "";
  if (killedPlayerIds.length === 0 && savedPlayerIds.length > 0) {
    morningSummary = "Ночь прошла тревожно, но Доктор сумел спасти жизнь! Никто не погиб.";
  } else if (killedPlayerIds.length === 0) {
    morningSummary = "Этой ночью город спал спокойно. Потерь нет.";
  } else {
    const names = killedPlayerIds.map((id) => playerNicknames[id] ?? "Игрок").join(", ");
    morningSummary = `На рассвете город недосчитался: ${names}.`;
    if (savedPlayerIds.length > 0) {
      morningSummary += " Одного из жителей удалось спасти.";
    }
  }

  return {
    killedPlayerIds,
    savedPlayerIds,
    transformedPlayerIds,
    blockedPlayerIds: Array.from(blockedSet),
    checkNotes,
    morningSummary,
  };
}

/**
 * Pure win condition evaluator for Mafia.
 */
export function checkMafiaWinCondition(
  alivePlayers: { id: string; roleCode: string }[]
): { finished: boolean; winnerSummary: string | null } {
  if (alivePlayers.length === 0) {
    return {
      finished: true,
      winnerSummary: "Ничья! В городе не осталось ни одного выжившего.",
    };
  }

  const mafiaAlive = alivePlayers.filter(
    (p) => p.roleCode === "MAFIA" || p.roleCode === "DON" || p.roleCode === "LAWYER"
  ).length;
  const maniacAlive = alivePlayers.filter((p) => p.roleCode === "MANIAC").length;
  const townAlive = alivePlayers.length - mafiaAlive - maniacAlive;

  if (mafiaAlive === 0 && maniacAlive === 0) {
    return {
      finished: true,
      winnerSummary: "Победа Мирных жителей! Все угрозы городу устранены.",
    };
  }

  if (maniacAlive > 0 && alivePlayers.length <= 2) {
    return {
      finished: true,
      winnerSummary: "Победа Маньяка! В городе не осталось никого, кто мог бы его остановить.",
    };
  }

  if (mafiaAlive > 0 && maniacAlive === 0 && mafiaAlive >= townAlive) {
    return {
      finished: true,
      winnerSummary: "Победа Мафии! Клан полностью захватил контроль над городом.",
    };
  }

  if (mafiaAlive > 0 && maniacAlive > 0 && mafiaAlive > townAlive + maniacAlive) {
    return {
      finished: true,
      winnerSummary: "Победа Мафии! Клан полностью захватил контроль над городом.",
    };
  }

  return { finished: false, winnerSummary: null };
}

export async function startMafiaGame(roomId: string) {
  const room = await prisma.room.findUnique({ where: { id: roomId } });
  if (!room) throw new Error("Комната не найдена.");

  const players = await prisma.sessionPlayer.findMany({
    where: { roomId },
    orderBy: { seatOrder: "asc" },
  });

  if (players.length < 5) {
    throw new Error("Для игры «Мафия» нужно минимум 5 игроков.");
  }

  const savedConfigs = await prisma.roomMafiaConfig.findMany({ where: { roomId } });
  const configMap: Record<string, number> =
    savedConfigs.length > 0
      ? Object.fromEntries(savedConfigs.map((c) => [c.roleCode, c.roleCount]))
      : getDefaultMafiaConfig(players.length);

  const rolePool: string[] = [];
  for (const [roleCode, count] of Object.entries(configMap)) {
    if (roleCode === "CIVILIAN") continue;
    if (!room.allowAdult && ADULT_MAFIA_ROLES.has(roleCode)) continue;
    for (let i = 0; i < Math.max(0, count); i++) {
      rolePool.push(roleCode);
    }
  }

  if (rolePool.length >= players.length) {
    throw new Error("Специальных ролей больше или равно числу игроков. Уменьшите их количество в настройках.");
  }
  if (!rolePool.includes("MAFIA") && !rolePool.includes("DON")) {
    rolePool.push("MAFIA");
  }

  const mafiaTeamCount = rolePool.filter(
    (r) => r === "MAFIA" || r === "DON" || r === "LAWYER"
  ).length;
  if (mafiaTeamCount * 2 >= players.length) {
    throw new Error(
      "Слишком много ролей мафии для текущего числа игроков — партия закончится сразу. Уменьшите число мафии в настройках."
    );
  }

  while (rolePool.length < players.length) {
    rolePool.push("CIVILIAN");
  }

  const shuffledRoles = shuffleArray(rolePool);

  await prisma.$transaction(async (tx) => {
    await tx.mafiaPlayerRole.deleteMany({ where: { roomId } });
    await tx.mafiaNightAction.deleteMany({ where: { roomId } });
    await tx.mafiaNomination.deleteMany({ where: { roomId } });
    await tx.vote.deleteMany({ where: { roomId } });

    await tx.sessionPlayer.updateMany({
      where: { roomId },
      data: { isAlive: true },
    });

    await tx.mafiaPlayerRole.createMany({
      data: players.map((p, idx) => ({
        playerId: p.id,
        roomId,
        roleCode: shuffledRoles[idx],
      })),
    });

    await tx.room.update({
      where: { id: roomId },
      data: { statusCode: "IN_PROGRESS", lastActivityAt: new Date() },
    });

    await tx.gameState.upsert({
      where: { roomId },
      update: {
        phaseCode: "MAFIA_MEET",
        roundNumber: 1,
        activePlayerId: null,
        phaseEndsAt: new Date(Date.now() + 25 * 1000),
        winnerSummary: null,
      },
      create: {
        roomId,
        phaseCode: "MAFIA_MEET",
        roundNumber: 1,
        phaseEndsAt: new Date(Date.now() + 25 * 1000),
      },
    });
  });
}

export async function advanceMafiaPhase(roomId: string, roundTimerSec: number) {
  const [room, gs] = await Promise.all([
    prisma.room.findUnique({ where: { id: roomId }, select: { playModeCode: true } }),
    prisma.gameState.findUnique({ where: { roomId } }),
  ]);
  if (!gs) return;
  const isPass = room?.playModeCode === "PASS_AND_PLAY";

  if (gs.phaseCode === "MAFIA_MEET" || gs.phaseCode === "MAFIA_MORNING") {
    await prisma.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "MAFIA_DAY",
        activePlayerId: null,
        phaseEndsAt:
          isPass || roundTimerSec <= 0 ? null : new Date(Date.now() + roundTimerSec * 1000),
        winnerSummary: null,
      },
    });
  } else if (gs.phaseCode === "MAFIA_DAY") {
    await prisma.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "MAFIA_VOTE",
        activePlayerId: null,
        phaseEndsAt: isPass ? null : new Date(Date.now() + MAFIA_VOTE_DURATION_SEC * 1000),
      },
    });
  } else if (gs.phaseCode === "MAFIA_VOTE") {
    await resolveMafiaDayVote(roomId);
  } else if (gs.phaseCode === "MAFIA_LAST_WORD") {
    await prisma.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "MAFIA_NIGHT",
        activePlayerId: null,
        phaseEndsAt: isPass ? null : new Date(Date.now() + 45 * 1000),
      },
    });
  } else if (gs.phaseCode === "MAFIA_NIGHT") {
    await resolveMafiaNight(roomId);
  }
}

export async function nominateMafiaPlayer(
  roomId: string,
  nominatorId: string,
  nomineeId: string
) {
  const gs = await prisma.gameState.findUnique({ where: { roomId } });
  if (!gs || gs.phaseCode !== "MAFIA_DAY") {
    throw new Error("Выдвигать кандидатов можно только днём.");
  }
  const nominator = await prisma.sessionPlayer.findUnique({ where: { id: nominatorId } });
  const nominee = await prisma.sessionPlayer.findUnique({ where: { id: nomineeId } });
  if (!nominator?.isAlive || !nominee?.isAlive) {
    throw new Error("Голосовать и выдвигать могут только живые игроки.");
  }

  await prisma.mafiaNomination.upsert({
    where: {
      roomId_roundNumber_nomineePlayerId: {
        roomId,
        roundNumber: gs.roundNumber,
        nomineePlayerId: nomineeId,
      },
    },
    update: { nominatorPlayerId: nominatorId },
    create: {
      roomId,
      roundNumber: gs.roundNumber,
      nominatorPlayerId: nominatorId,
      nomineePlayerId: nomineeId,
    },
  });
}

export async function castMafiaVote(
  roomId: string,
  voterId: string,
  targetPlayerId: string
): Promise<{ resolved: boolean; expired: boolean }> {
  const [gs, room] = await Promise.all([
    prisma.gameState.findUnique({ where: { roomId } }),
    prisma.room.findUnique({ where: { id: roomId }, select: { playModeCode: true } }),
  ]);
  if (!gs || gs.phaseCode !== "MAFIA_VOTE") {
    throw new Error("Сейчас не фаза дневного голосования.");
  }

  if (
    room?.playModeCode !== "PASS_AND_PLAY" &&
    gs.phaseEndsAt &&
    Date.now() > gs.phaseEndsAt.getTime()
  ) {
    await resolveMafiaDayVote(roomId);
    return { resolved: true, expired: true };
  }

  const voter = await prisma.sessionPlayer.findUnique({ where: { id: voterId } });
  const target = await prisma.sessionPlayer.findUnique({ where: { id: targetPlayerId } });
  if (!voter?.isAlive || !target?.isAlive) {
    throw new Error("Некорректный голос.");
  }

  const aliveNominations = await prisma.mafiaNomination.findMany({
    where: {
      roomId,
      roundNumber: gs.roundNumber,
      nominee: { isAlive: true },
    },
    select: { nomineePlayerId: true },
  });
  if (
    aliveNominations.length > 0 &&
    !aliveNominations.some((n) => n.nomineePlayerId === targetPlayerId)
  ) {
    throw new Error("Голосовать можно только за выдвинутых кандидатов.");
  }

  await prisma.vote.upsert({
    where: {
      roomId_roundNumber_voteStage_voterPlayerId: {
        roomId,
        roundNumber: gs.roundNumber,
        voteStage: 1,
        voterPlayerId: voterId,
      },
    },
    update: { targetPlayerId },
    create: {
      roomId,
      roundNumber: gs.roundNumber,
      voteStage: 1,
      voterPlayerId: voterId,
      targetPlayerId,
    },
  });

  const aliveCount = await prisma.sessionPlayer.count({
    where: { roomId, isAlive: true },
  });
  const voteCount = await prisma.vote.count({
    where: { roomId, roundNumber: gs.roundNumber, voteStage: 1 },
  });

  if (voteCount >= aliveCount) {
    await resolveMafiaDayVote(roomId);
    return { resolved: true, expired: false };
  }

  return { resolved: false, expired: false };
}

export async function resolveMafiaDayVote(roomId: string) {
  const [room, gs] = await Promise.all([
    prisma.room.findUnique({ where: { id: roomId }, select: { playModeCode: true } }),
    prisma.gameState.findUnique({ where: { roomId } }),
  ]);
  if (!gs || gs.phaseCode !== "MAFIA_VOTE") return;
  const isPass = room?.playModeCode === "PASS_AND_PLAY";

  const votes = await prisma.vote.findMany({
    where: { roomId, roundNumber: gs.roundNumber, voteStage: 1 },
  });

  const counts: Record<string, number> = {};
  for (const v of votes) {
    counts[v.targetPlayerId] = (counts[v.targetPlayerId] ?? 0) + 1;
  }

  let eliminatedId: string | null = null;
  const entries = Object.entries(counts);
  if (entries.length > 0) {
    const maxVotes = Math.max(...entries.map(([, c]) => c));
    const top = entries.filter(([, c]) => c === maxVotes);
    if (top.length === 1) {
      eliminatedId = top[0][0];
    }
  }

  let note =
    entries.length === 0
      ? "Никто не проголосовал — все остались за столом."
      : "Ничья на голосовании — город не смог договориться, никто не выбыл.";
  if (eliminatedId) {
    const elim = await prisma.sessionPlayer.update({
      where: { id: eliminatedId },
      data: { isAlive: false },
    });
    note = `По итогам дня город покинул(а) ${elim.nickname}.`;
  }

  const aliveWithRoles = await prisma.sessionPlayer.findMany({
    where: { roomId, isAlive: true },
    include: { mafiaRole: true },
  });

  const win = checkMafiaWinCondition(
    aliveWithRoles.map((p) => ({
      id: p.id,
      roleCode: p.mafiaRole?.roleCode ?? "CIVILIAN",
    }))
  );

  if (win.finished) {
    await prisma.room.update({ where: { id: roomId }, data: { statusCode: "FINISHED" } });
    await prisma.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "MAFIA_RESULT",
        activePlayerId: null,
        phaseEndsAt: null,
        winnerSummary: win.winnerSummary,
      },
    });
    return;
  }

  if (eliminatedId) {
    await prisma.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "MAFIA_LAST_WORD",
        activePlayerId: eliminatedId,
        phaseEndsAt: isPass ? null : new Date(Date.now() + MAFIA_LAST_WORD_DURATION_SEC * 1000),
        winnerSummary: note,
      },
    });
    return;
  }

  await prisma.gameState.update({
    where: { roomId },
    data: {
      phaseCode: "MAFIA_NIGHT",
      activePlayerId: null,
      phaseEndsAt: isPass ? null : new Date(Date.now() + 45 * 1000),
      winnerSummary: note,
    },
  });
}

async function checkAndResolveMafiaNight(
  roomId: string,
  roundNumber: number,
  playModeCode: string
) {
  const alivePlayers = await prisma.sessionPlayer.findMany({
    where: { roomId, isAlive: true },
    include: { mafiaRole: true },
  });

  const requiredSteps = getRequiredMafiaNightSteps(
    playModeCode,
    alivePlayers.map((p) => ({
      id: p.id,
      roleCode: p.mafiaRole?.roleCode ?? "CIVILIAN",
    }))
  );

  const submittedCount = await prisma.mafiaNightAction.count({
    where: {
      roomId,
      roundNumber,
      actionType: playModeCode === "PASS_AND_PLAY" ? { not: "INFO" } : { notIn: ["INFO", "SLEEP"] },
    },
  });

  if (submittedCount >= requiredSteps) {
    await resolveMafiaNight(roomId);
  }
}

export async function submitMafiaNightAction(
  roomId: string,
  actorId: string,
  targetPlayerId: string
) {
  const [gs, room] = await Promise.all([
    prisma.gameState.findUnique({ where: { roomId } }),
    prisma.room.findUnique({ where: { id: roomId }, select: { playModeCode: true } }),
  ]);
  if (!gs || gs.phaseCode !== "MAFIA_NIGHT") {
    throw new Error("Ночные действия доступны только ночью.");
  }

  const actor = await prisma.sessionPlayer.findUnique({
    where: { id: actorId },
    include: { mafiaRole: true },
  });
  const target = await prisma.sessionPlayer.findUnique({ where: { id: targetPlayerId } });
  if (!actor?.isAlive || !actor.mafiaRole || !target?.isAlive) {
    throw new Error("Некорректная цель.");
  }

  const roleCode = actor.mafiaRole.roleCode;
  if (!NIGHT_ACTIVE_ROLES.includes(roleCode)) {
    throw new Error("Ваша роль спит ночью.");
  }
  if (roleCode !== "DOCTOR" && roleCode !== "LAWYER" && actorId === targetPlayerId) {
    throw new Error("Нельзя выбирать самого себя.");
  }

  // Doctor cannot heal the same player two nights in a row
  if (roleCode === "DOCTOR" && gs.roundNumber > 1) {
    const prevHeal = await prisma.mafiaNightAction.findUnique({
      where: {
        roomId_roundNumber_actorPlayerId: {
          roomId,
          roundNumber: gs.roundNumber - 1,
          actorPlayerId: actorId,
        },
      },
    });
    if (prevHeal && prevHeal.actionType === "HEAL" && prevHeal.targetPlayerId === targetPlayerId) {
      throw new Error("Доктор не может лечить одного и того же игрока две ночи подряд.");
    }
  }

  const actionType =
    roleCode === "DOCTOR"
      ? "HEAL"
      : roleCode === "COMMISSIONER"
        ? "CHECK"
        : roleCode === "COURTESAN" || roleCode === "STRIPPER"
          ? "BLOCK"
          : roleCode === "LAWYER"
            ? "ALIBI"
            : "KILL";

  await prisma.mafiaNightAction.upsert({
    where: {
      roomId_roundNumber_actorPlayerId: {
        roomId,
        roundNumber: gs.roundNumber,
        actorPlayerId: actorId,
      },
    },
    update: { targetPlayerId, actionType },
    create: {
      roomId,
      roundNumber: gs.roundNumber,
      actorPlayerId: actorId,
      targetPlayerId,
      actionType,
    },
  });

  await checkAndResolveMafiaNight(roomId, gs.roundNumber, room?.playModeCode ?? "IN_PERSON");
}

/**
 * Registers a sleeping player's confirmation in PASS_AND_PLAY mode so civilians
 * and unconverted werewolves still take a turn with the phone at night.
 */
export async function submitMafiaNightSleep(roomId: string, actorId: string) {
  const [gs, room] = await Promise.all([
    prisma.gameState.findUnique({ where: { roomId } }),
    prisma.room.findUnique({ where: { id: roomId }, select: { playModeCode: true } }),
  ]);
  if (!gs || gs.phaseCode !== "MAFIA_NIGHT") {
    throw new Error("Ночные действия доступны только ночью.");
  }
  if (room?.playModeCode !== "PASS_AND_PLAY") {
    throw new Error("Подтверждение сна доступно только в режиме «Один телефон на всех».");
  }

  const actor = await prisma.sessionPlayer.findUnique({
    where: { id: actorId },
    include: { mafiaRole: true },
  });
  if (!actor?.isAlive || !actor.mafiaRole) {
    throw new Error("Некорректный игрок.");
  }
  if (NIGHT_ACTIVE_ROLES.includes(actor.mafiaRole.roleCode)) {
    throw new Error("Ваша роль активна ночью — выберите цель.");
  }

  await prisma.mafiaNightAction.upsert({
    where: {
      roomId_roundNumber_actorPlayerId: {
        roomId,
        roundNumber: gs.roundNumber,
        actorPlayerId: actorId,
      },
    },
    update: { targetPlayerId: actorId, actionType: "SLEEP" },
    create: {
      roomId,
      roundNumber: gs.roundNumber,
      actorPlayerId: actorId,
      targetPlayerId: actorId,
      actionType: "SLEEP",
    },
  });

  await checkAndResolveMafiaNight(roomId, gs.roundNumber, room.playModeCode);
}

export async function resolveMafiaNight(roomId: string) {
  const [room, gs] = await Promise.all([
    prisma.room.findUnique({ where: { id: roomId }, select: { playModeCode: true } }),
    prisma.gameState.findUnique({ where: { roomId } }),
  ]);
  if (!gs || gs.phaseCode !== "MAFIA_NIGHT") return;
  const isPass = room?.playModeCode === "PASS_AND_PLAY";

  const players = await prisma.sessionPlayer.findMany({
    where: { roomId },
    include: { mafiaRole: true },
  });
  const actions = await prisma.mafiaNightAction.findMany({
    where: { roomId, roundNumber: gs.roundNumber },
  });

  const aliveIdSet = new Set(players.filter((p) => p.isAlive).map((p) => p.id));
  const playerRoles: Record<string, string> = {};
  const playerNicknames: Record<string, string> = {};
  for (const p of players) {
    playerRoles[p.id] = p.mafiaRole?.roleCode ?? "CIVILIAN";
    playerNicknames[p.id] = p.nickname;
  }

  const res = resolveMafiaNightActions(
    actions
      .filter(
        (a) =>
          a.actionType !== "SLEEP" &&
          a.actionType !== "INFO" &&
          aliveIdSet.has(a.actorPlayerId) &&
          aliveIdSet.has(a.targetPlayerId)
      )
      .map((a) => ({
        actorPlayerId: a.actorPlayerId,
        targetPlayerId: a.targetPlayerId,
        roleCode: playerRoles[a.actorPlayerId] ?? "CIVILIAN",
      })),
    playerRoles,
    playerNicknames
  );

  await prisma.$transaction(async (tx) => {
    for (const note of res.checkNotes) {
      await tx.mafiaNightAction.upsert({
        where: {
          roomId_roundNumber_actorPlayerId: {
            roomId,
            roundNumber: gs.roundNumber,
            actorPlayerId: note.actorPlayerId,
          },
        },
        update: { resultNote: note.note },
        create: {
          roomId,
          roundNumber: gs.roundNumber,
          actorPlayerId: note.actorPlayerId,
          targetPlayerId: note.actorPlayerId,
          actionType: "INFO",
          resultNote: note.note,
        },
      });
    }

    if (res.transformedPlayerIds.length > 0) {
      await tx.mafiaPlayerRole.updateMany({
        where: { roomId, playerId: { in: res.transformedPlayerIds } },
        data: { roleCode: "MAFIA" },
      });
    }

    if (res.killedPlayerIds.length > 0) {
      await tx.sessionPlayer.updateMany({
        where: { id: { in: res.killedPlayerIds } },
        data: { isAlive: false },
      });
    }
  });

  const aliveAfterNight = await prisma.sessionPlayer.findMany({
    where: { roomId, isAlive: true },
    include: { mafiaRole: true },
  });

  const win = checkMafiaWinCondition(
    aliveAfterNight.map((p) => ({
      id: p.id,
      roleCode: p.mafiaRole?.roleCode ?? "CIVILIAN",
    }))
  );

  if (win.finished) {
    await prisma.room.update({ where: { id: roomId }, data: { statusCode: "FINISHED" } });
    await prisma.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "MAFIA_RESULT",
        activePlayerId: null,
        phaseEndsAt: null,
        winnerSummary: `${res.morningSummary} ${win.winnerSummary ?? ""}`.trim(),
      },
    });
    return;
  }

  const morningDurationSec = res.killedPlayerIds.length > 0 ? MAFIA_LAST_WORD_DURATION_SEC : 20;
  await prisma.gameState.update({
    where: { roomId },
    data: {
      phaseCode: "MAFIA_MORNING",
      roundNumber: gs.roundNumber + 1,
      activePlayerId: res.killedPlayerIds[0] ?? null,
      phaseEndsAt: isPass ? null : new Date(Date.now() + morningDurationSec * 1000),
      winnerSummary: res.morningSummary,
    },
  });
}

/**
 * Safely removes a player kicked by the host during an active Mafia match.
 * Handles win checks immediately and unblocks active voting / night phases.
 */
export async function handleMafiaPlayerKicked(
  roomId: string,
  targetPlayerId: string
): Promise<{ phaseChanged: boolean; nextPhaseCode: string | null; note: string }> {
  const [room, gs, target] = await Promise.all([
    prisma.room.findUnique({ where: { id: roomId }, select: { playModeCode: true } }),
    prisma.gameState.findUnique({ where: { roomId } }),
    prisma.sessionPlayer.findUnique({ where: { id: targetPlayerId } }),
  ]);

  if (!target) {
    return {
      phaseChanged: false,
      nextPhaseCode: gs?.phaseCode ?? null,
      note: "Игрок уже покинул комнату.",
    };
  }

  await prisma.sessionPlayer.delete({ where: { id: targetPlayerId } });

  if (!gs || gs.phaseCode === "MAFIA_RESULT") {
    return {
      phaseChanged: false,
      nextPhaseCode: gs?.phaseCode ?? null,
      note: `Игрок ${target.nickname} исключён хостом.`,
    };
  }

  const aliveWithRoles = await prisma.sessionPlayer.findMany({
    where: { roomId, isAlive: true },
    include: { mafiaRole: true },
  });

  const win = checkMafiaWinCondition(
    aliveWithRoles.map((p) => ({
      id: p.id,
      roleCode: p.mafiaRole?.roleCode ?? "CIVILIAN",
    }))
  );

  if (win.finished || aliveWithRoles.length < 2) {
    const summary = `Игрок ${target.nickname} исключён хостом. ${
      win.winnerSummary ?? "Недостаточно игроков для продолжения партии."
    }`;
    await prisma.room.update({ where: { id: roomId }, data: { statusCode: "FINISHED" } });
    await prisma.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "MAFIA_RESULT",
        phaseEndsAt: null,
        winnerSummary: summary,
      },
    });
    return { phaseChanged: true, nextPhaseCode: "MAFIA_RESULT", note: summary };
  }

  const baseNote = `Игрок ${target.nickname} исключён хостом.`;

  if (gs.phaseCode === "MAFIA_VOTE") {
    const voteCount = await prisma.vote.count({
      where: { roomId, roundNumber: gs.roundNumber, voteStage: 1 },
    });
    if (voteCount >= aliveWithRoles.length) {
      await resolveMafiaDayVote(roomId);
      const after = await prisma.gameState.findUnique({
        where: { roomId },
        select: { phaseCode: true },
      });
      return {
        phaseChanged: true,
        nextPhaseCode: after?.phaseCode ?? null,
        note: `${baseNote} Голосование завершено.`,
      };
    }
  } else if (gs.phaseCode === "MAFIA_LAST_WORD" && gs.activePlayerId === targetPlayerId) {
    await prisma.gameState.update({
      where: { roomId },
      data: {
        phaseCode: "MAFIA_NIGHT",
        activePlayerId: null,
        phaseEndsAt:
          room?.playModeCode === "PASS_AND_PLAY" ? null : new Date(Date.now() + 45 * 1000),
        winnerSummary: `${baseNote} Наступает ночь.`,
      },
    });
    return {
      phaseChanged: true,
      nextPhaseCode: "MAFIA_NIGHT",
      note: `${baseNote} Переходим к ночи.`,
    };
  } else if (gs.phaseCode === "MAFIA_MORNING" && gs.activePlayerId === targetPlayerId) {
    await prisma.gameState.update({
      where: { roomId },
      data: { activePlayerId: null },
    });
  } else if (gs.phaseCode === "MAFIA_NIGHT") {
    const prevPhase = gs.phaseCode;
    await checkAndResolveMafiaNight(roomId, gs.roundNumber, room?.playModeCode ?? "IN_PERSON");
    const after = await prisma.gameState.findUnique({
      where: { roomId },
      select: { phaseCode: true },
    });
    const changed = Boolean(after && after.phaseCode !== prevPhase);
    return {
      phaseChanged: changed,
      nextPhaseCode: after?.phaseCode ?? null,
      note: changed ? `${baseNote} Ночь завершена.` : baseNote,
    };
  }

  return {
    phaseChanged: false,
    nextPhaseCode: gs.phaseCode,
    note: baseNote,
  };
}
