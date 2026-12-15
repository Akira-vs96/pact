import { prisma } from "@/lib/prisma";
import type {
  BunkerCardView,
  GameTypeCode,
  RoomStatePayload,
  RoomStatusCode,
} from "@/lib/types";
import { tallyBunkerVotes } from "./engines/bunkerEngine";
import { getDefaultMafiaConfig } from "./engines/mafiaEngine";

/**
 * Builds a strict, per-player sanitized state payload.
 * Never leaks hidden Bunker cards, other players' Mafia roles, or unguessed Empire words.
 */
export async function buildPlayerRoomState(
  roomId: string,
  viewerPlayerId: string
): Promise<RoomStatePayload | null> {
  const room = await prisma.room.findUnique({
    where: { id: roomId },
    include: {
      players: { orderBy: { seatOrder: "asc" } },
      gameState: {
        include: {
          phase: true,
          bunkerCatastrophe: true,
          bunkerFacility: true,
          empireTheme: true,
        },
      },
      mafiaConfigs: true,
    },
  });

  if (!room) return null;

  const me = room.players.find((p) => p.id === viewerPlayerId);
  if (!me) return null;

  const empireThemes = await prisma.empireTheme.findMany({
    orderBy: { id: "asc" },
  });

  const mafiaConfig: Record<string, number> =
    room.mafiaConfigs.length > 0
      ? Object.fromEntries(room.mafiaConfigs.map((c) => [c.roleCode, c.roleCount]))
      : getDefaultMafiaConfig(Math.max(5, room.players.length));

  const gs = room.gameState;

  let bunker: RoomStatePayload["bunker"] = null;
  let mafia: RoomStatePayload["mafia"] = null;
  let empire: RoomStatePayload["empire"] = null;

  if (gs && room.gameTypeCode === "BUNKER") {
    const allPlayerCards = await prisma.bunkerPlayerCard.findMany({
      where: { roomId },
      include: {
        card: { include: { category: true } },
      },
      orderBy: { card: { category: { sortOrder: "asc" } } },
    });

    const mapCard = (pc: (typeof allPlayerCards)[number]): BunkerCardView => ({
      id: pc.id,
      cardId: pc.cardId,
      categoryCode: pc.card.categoryCode,
      categoryLabel: pc.card.category.label,
      isMandatoryFirstRound: pc.card.category.isMandatoryFirstRound,
      title: pc.card.title,
      detail: pc.card.detail,
      utilityScore: pc.card.utilityScore,
      actionEffectCode: pc.card.actionEffectCode,
      isRevealed: pc.isRevealed,
      revealedInRound: pc.revealedInRound,
      isUsed: pc.isUsed,
    });

    const myCards = allPlayerCards
      .filter((c) => c.playerId === viewerPlayerId)
      .map(mapCard);

    const revealedCardsByPlayer: Record<string, BunkerCardView[]> = {};
    for (const p of room.players) {
      revealedCardsByPlayer[p.id] = allPlayerCards
        .filter((c) => c.playerId === p.id && c.isRevealed)
        .map(mapCard);
    }

    const voteStage = gs.phaseCode === "BUNKER_TIEBREAK" ? 2 : 1;
    const currentVotes = await prisma.vote.findMany({
      where: { roomId, roundNumber: gs.roundNumber, voteStage },
    });
    const myVote = currentVotes.find((v) => v.voterPlayerId === viewerPlayerId);

    let tieCandidates: string[] = [];
    if (gs.phaseCode === "BUNKER_TIEBREAK") {
      const stage1Votes = await prisma.vote.findMany({
        where: { roomId, roundNumber: gs.roundNumber, voteStage: 1 },
      });
      tieCandidates = tallyBunkerVotes(stage1Votes).tiedCandidateIds;
    }

    bunker = {
      catastrophe: gs.bunkerCatastrophe
        ? {
            id: gs.bunkerCatastrophe.id,
            title: gs.bunkerCatastrophe.title,
            description: gs.bunkerCatastrophe.description,
            severity: gs.bunkerCatastrophe.severity,
            survivalRequirement: gs.bunkerCatastrophe.survivalRequirement,
          }
        : null,
      facility: gs.bunkerFacility
        ? {
            id: gs.bunkerFacility.id,
            title: gs.bunkerFacility.title,
            areaSqm: gs.bunkerFacility.areaSqm,
            foodMonths: gs.bunkerFacility.foodMonths,
            conditionNote: gs.bunkerFacility.conditionNote,
            problemDescription: gs.bunkerFacility.problemDescription,
          }
        : null,
      slotsTotal: gs.bunkerSlotsTotal ?? Math.max(1, Math.floor(room.players.length / 2)),
      revealedCardsByPlayer,
      myCards,
      votedPlayerIds: currentVotes.map((v) => v.voterPlayerId),
      myVoteTargetId: myVote?.targetPlayerId ?? null,
      tieCandidates,
      voteCounts: null,
      lastEliminatedNickname:
        gs.phaseCode !== "BUNKER_RESULT" ? gs.winnerSummary : null,
    };
  }

  if (gs && room.gameTypeCode === "MAFIA") {
    const roles = await prisma.mafiaPlayerRole.findMany({
      where: { roomId },
      include: { role: true },
    });
    const myRoleRow = roles.find((r) => r.playerId === viewerPlayerId);
    const isViewerMafia =
      myRoleRow?.roleCode === "MAFIA" || myRoleRow?.roleCode === "DON";

    const mafiaAllies = isViewerMafia
      ? roles
          .filter(
            (r) =>
              (r.roleCode === "MAFIA" || r.roleCode === "DON") &&
              r.playerId !== viewerPlayerId
          )
          .map((r) => {
            const p = room.players.find((pl) => pl.id === r.playerId);
            return {
              id: r.playerId,
              nickname: p?.nickname ?? "Союзник",
              roleTitle: r.role.title,
            };
          })
      : [];

    const nominations = await prisma.mafiaNomination.findMany({
      where: { roomId, roundNumber: gs.roundNumber },
    });

    const votes = await prisma.vote.findMany({
      where: { roomId, roundNumber: gs.roundNumber, voteStage: 1 },
    });
    const myVote = votes.find((v) => v.voterPlayerId === viewerPlayerId);

    const nightActions = await prisma.mafiaNightAction.findMany({
      where: { roomId, roundNumber: gs.roundNumber },
    });
    const myNightAction = nightActions.find((a) => a.actorPlayerId === viewerPlayerId);

    // Most recent check result note for Commissioner / Don
    const lastCheckAction = await prisma.mafiaNightAction.findFirst({
      where: {
        roomId,
        actorPlayerId: viewerPlayerId,
        resultNote: { not: null },
      },
      orderBy: { roundNumber: "desc" },
    });

    // Doctor's previous night target (forbidden to repeat)
    let lastBlockedDoctorTargetId: string | null = null;
    if (myRoleRow?.roleCode === "DOCTOR" && gs.roundNumber > 1) {
      const prevHeal = await prisma.mafiaNightAction.findUnique({
        where: {
          roomId_roundNumber_actorPlayerId: {
            roomId,
            roundNumber: gs.roundNumber - 1,
            actorPlayerId: viewerPlayerId,
          },
        },
      });
      lastBlockedDoctorTargetId = prevHeal?.targetPlayerId ?? null;
    }

    const nightTotalActors = roles.filter((r) => {
      const pl = room.players.find((p) => p.id === r.playerId);
      return (
        pl?.isAlive &&
        ["MAFIA", "DON", "COMMISSIONER", "DOCTOR", "MANIAC"].includes(r.roleCode)
      );
    }).length;

    mafia = {
      myRole: myRoleRow
        ? {
            code: myRoleRow.role.code,
            title: myRoleRow.role.title,
            team: myRoleRow.role.team,
            description: myRoleRow.role.description,
          }
        : null,
      mafiaAllies,
      roleCounts: mafiaConfig,
      nominations: nominations.map((n) => ({
        nomineeId: n.nomineePlayerId,
        nominatorId: n.nominatorPlayerId,
      })),
      votedPlayerIds: votes.map((v) => v.voterPlayerId),
      myVoteTargetId: myVote?.targetPlayerId ?? null,
      myNightTargetId: myNightAction?.targetPlayerId ?? null,
      myNightActionResult: lastCheckAction?.resultNote ?? null,
      lastBlockedDoctorTargetId,
      nightDoneCount: nightActions.length,
      nightTotalActors,
      morningReport: gs.phaseCode !== "MAFIA_RESULT" ? gs.winnerSummary : null,
    };
  }

  if (gs && room.gameTypeCode === "EMPIRE") {
    const submissions = await prisma.empireSubmission.findMany({
      where: { roomId },
      orderBy: { displayOrder: "asc" },
    });
    const mySub = submissions.find((s) => s.playerId === viewerPlayerId);

    const allegiancesRows = await prisma.empireAllegiance.findMany({
      where: { roomId },
    });
    const allegiances: Record<string, string> = {};
    for (const a of allegiancesRows) {
      allegiances[a.playerId] = a.emperorPlayerId;
    }

    const themeObj = gs.empireCustomTheme
      ? {
          id: null,
          title: gs.empireCustomTheme,
          description: "Пользовательская тема ведущего",
          exampleHint: "Загадайте слово в рамках выбранной темы",
        }
      : gs.empireTheme
        ? {
            id: gs.empireTheme.id,
            title: gs.empireTheme.title,
            description: gs.empireTheme.description,
            exampleHint: gs.empireTheme.exampleHint,
          }
        : null;

    empire = {
      theme: themeObj,
      hasSubmitted: Boolean(mySub),
      myWord: mySub?.wordDisplay ?? null,
      submittedCount: submissions.length,
      totalPlayers: room.players.length,
      // Only expose full list during MEMORIZE or RESULT!
      memorizeList:
        gs.phaseCode === "EMPIRE_MEMORIZE" || gs.phaseCode === "EMPIRE_RESULT"
          ? submissions.map((s) => ({
              wordDisplay: s.wordDisplay,
              displayOrder: s.displayOrder ?? 0,
              isGuessed: s.isGuessed,
            }))
          : [],
      remainingWords:
        gs.phaseCode === "EMPIRE_GUESS"
          ? submissions
              .filter((s) => !s.isGuessed)
              .map((s) => s.wordDisplay)
              .sort((a, b) => a.localeCompare(b, "ru"))
          : [],
      allegiances,
      lastEventNote: gs.phaseCode !== "EMPIRE_RESULT" ? gs.winnerSummary : null,
    };
  }

  return {
    room: {
      id: room.id,
      code: room.code,
      gameTypeCode: room.gameTypeCode as GameTypeCode,
      statusCode: room.statusCode as RoomStatusCode,
      hostPlayerId: room.hostPlayerId,
      roundTimerSec: room.roundTimerSec,
    },
    me: {
      id: me.id,
      nickname: me.nickname,
      avatarColor: me.avatarColor,
      seatOrder: me.seatOrder,
      isHost: me.isHost,
      isAlive: me.isAlive,
      isConnected: me.isConnected,
    },
    players: room.players.map((p) => ({
      id: p.id,
      nickname: p.nickname,
      avatarColor: p.avatarColor,
      seatOrder: p.seatOrder,
      isHost: p.isHost,
      isAlive: p.isAlive,
      isConnected: p.isConnected,
    })),
    gameState: gs
      ? {
          phaseCode: gs.phaseCode,
          phaseLabel: gs.phase.label,
          roundNumber: gs.roundNumber,
          activePlayerId: gs.activePlayerId,
          phaseEndsAt: gs.phaseEndsAt ? gs.phaseEndsAt.toISOString() : null,
          winnerSummary: gs.winnerSummary,
        }
      : null,
    mafiaConfig,
    empireThemeId: gs?.empireThemeId ?? null,
    empireCustomTheme: gs?.empireCustomTheme ?? null,
    empireThemes,
    bunker,
    mafia,
    empire,
  };
}
