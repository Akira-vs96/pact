import { prisma } from "@/lib/prisma";
import type {
  BunkerCardView,
  GameSubModeCode,
  GameTypeCode,
  PlayModeCode,
  RoomStatePayload,
  RoomStatusCode,
} from "@/lib/types";
import { getBunkerRoundPlan, isBunkerVotingRound, tallyBunkerVotes } from "./engines/bunkerEngine";
import { getEmpireWordsPerPlayer } from "./engines/empireEngine";
import { getDefaultMafiaConfig, getRequiredMafiaNightSteps } from "./engines/mafiaEngine";
import { buildChatAuthForPlayer } from "./chatService";
import { getPlayerConnectionStatus } from "./roomPresence";
import { getStaticCatalogs, type StaticCatalogs } from "./staticCatalogCache";

type LoadedRoom = NonNullable<Awaited<ReturnType<typeof fetchRoomWithRelations>>>;
type LoadedBunkerCard = Awaited<ReturnType<typeof fetchBunkerCards>>[number];
type LoadedBunkerEvent = Awaited<ReturnType<typeof fetchBunkerEvents>>[number];
type LoadedVote = Awaited<ReturnType<typeof prisma.vote.findMany>>[number];
type LoadedMafiaRole = Awaited<ReturnType<typeof fetchMafiaRoles>>[number];
type LoadedMafiaNomination = Awaited<ReturnType<typeof prisma.mafiaNomination.findMany>>[number];
type LoadedMafiaNightAction = Awaited<ReturnType<typeof prisma.mafiaNightAction.findMany>>[number];
type LoadedEmpireSubmission = Awaited<ReturnType<typeof prisma.empireSubmission.findMany>>[number];
type LoadedEmpireAllegiance = Awaited<ReturnType<typeof prisma.empireAllegiance.findMany>>[number];
type LoadedEmpireRewatchVote = Awaited<ReturnType<typeof prisma.empireRewatchVote.findMany>>[number];

function fetchRoomWithRelations(roomId: string) {
  return prisma.room.findUnique({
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
}

function fetchBunkerCards(roomId: string) {
  return prisma.bunkerPlayerCard.findMany({
    where: { roomId },
    include: { card: { include: { category: true } } },
    orderBy: { card: { category: { sortOrder: "asc" } } },
  });
}

function fetchBunkerEvents(roomId: string) {
  return prisma.bunkerRoomEvent.findMany({
    where: { roomId },
    include: { event: true },
    orderBy: { createdAt: "desc" },
  });
}

function fetchMafiaRoles(roomId: string) {
  return prisma.mafiaPlayerRole.findMany({
    where: { roomId },
    include: { role: true },
  });
}

export interface RoomStateSnapshot {
  room: LoadedRoom;
  catalogs: StaticCatalogs;
  bunker: {
    allPlayerCards: LoadedBunkerCard[];
    roomEvents: LoadedBunkerEvent[];
    currentVotes: LoadedVote[];
    stage1Votes: LoadedVote[];
  } | null;
  mafia: {
    roles: LoadedMafiaRole[];
    nominations: LoadedMafiaNomination[];
    votes: LoadedVote[];
    currentNightActions: LoadedMafiaNightAction[];
    allCheckActions: LoadedMafiaNightAction[];
    prevRoundActions: LoadedMafiaNightAction[];
  } | null;
  empire: {
    submissions: LoadedEmpireSubmission[];
    allegiances: LoadedEmpireAllegiance[];
    rewatchVotes: LoadedEmpireRewatchVote[];
  } | null;
}

/**
 * Loads all room data once per broadcast so per-player projection performs zero DB queries.
 */
export async function loadRoomStateSnapshot(roomId: string): Promise<RoomStateSnapshot | null> {
  const [room, catalogs] = await Promise.all([
    fetchRoomWithRelations(roomId),
    getStaticCatalogs(),
  ]);

  if (!room) return null;

  const gs = room.gameState;
  let bunker: RoomStateSnapshot["bunker"] = null;
  let mafia: RoomStateSnapshot["mafia"] = null;
  let empire: RoomStateSnapshot["empire"] = null;

  if (gs && room.gameTypeCode === "BUNKER") {
    const isTiebreak = gs.phaseCode === "BUNKER_TIEBREAK";
    const voteStage = isTiebreak ? 2 : 1;
    const [allPlayerCards, roomEvents, currentVotes, stage1Votes] = await Promise.all([
      fetchBunkerCards(roomId),
      fetchBunkerEvents(roomId),
      prisma.vote.findMany({ where: { roomId, roundNumber: gs.roundNumber, voteStage } }),
      isTiebreak
        ? prisma.vote.findMany({ where: { roomId, roundNumber: gs.roundNumber, voteStage: 1 } })
        : Promise.resolve<LoadedVote[]>([]),
    ]);
    bunker = { allPlayerCards, roomEvents, currentVotes, stage1Votes };
  } else if (gs && room.gameTypeCode === "MAFIA") {
    const [roles, nominations, votes, currentNightActions, allCheckActions, prevRoundActions] =
      await Promise.all([
        fetchMafiaRoles(roomId),
        prisma.mafiaNomination.findMany({ where: { roomId, roundNumber: gs.roundNumber } }),
        prisma.vote.findMany({ where: { roomId, roundNumber: gs.roundNumber, voteStage: 1 } }),
        prisma.mafiaNightAction.findMany({ where: { roomId, roundNumber: gs.roundNumber } }),
        prisma.mafiaNightAction.findMany({
          where: { roomId, resultNote: { not: null } },
          orderBy: { roundNumber: "desc" },
        }),
        gs.roundNumber > 1
          ? prisma.mafiaNightAction.findMany({
              where: { roomId, roundNumber: gs.roundNumber - 1 },
            })
          : Promise.resolve<LoadedMafiaNightAction[]>([]),
      ]);
    mafia = { roles, nominations, votes, currentNightActions, allCheckActions, prevRoundActions };
  } else if (gs && room.gameTypeCode === "EMPIRE") {
    const [submissions, allegiances, rewatchVotes] = await Promise.all([
      prisma.empireSubmission.findMany({ where: { roomId }, orderBy: { displayOrder: "asc" } }),
      prisma.empireAllegiance.findMany({ where: { roomId } }),
      gs.empireRewatchActive
        ? prisma.empireRewatchVote.findMany({
            where: { roomId, requestNumber: gs.empireRewatchCount },
          })
        : Promise.resolve<LoadedEmpireRewatchVote[]>([]),
    ]);
    empire = { submissions, allegiances, rewatchVotes };
  }

  return { room, catalogs, bunker, mafia, empire };
}

/**
 * Pure synchronous per-player sanitized projection built from a loaded snapshot.
 * Never leaks hidden Bunker cards, other players' Mafia roles, or unguessed Empire words.
 */
export function projectRoomStateForPlayer(
  snapshot: RoomStateSnapshot,
  viewerPlayerId: string,
  passViewerId?: string
): RoomStatePayload | null {
  const { room, catalogs } = snapshot;
  const me = room.players.find((p) => p.id === viewerPlayerId);
  if (!me) return null;

  const effectivePlayer =
    room.playModeCode === "PASS_AND_PLAY" && me.isHost && passViewerId
      ? (room.players.find((p) => p.id === passViewerId) ?? me)
      : me;
  const targetViewerId = effectivePlayer.id;

  const empireThemesRows = room.allowAdult
    ? catalogs.empireThemes
    : catalogs.empireThemes.filter((t) => !t.isAdult);

  const mafiaConfig: Record<string, number> =
    room.mafiaConfigs.length > 0
      ? Object.fromEntries(room.mafiaConfigs.map((c) => [c.roleCode, c.roleCount]))
      : getDefaultMafiaConfig(Math.max(5, room.players.length));

  const gs = room.gameState;

  let bunker: RoomStatePayload["bunker"] = null;
  let mafia: RoomStatePayload["mafia"] = null;
  let empire: RoomStatePayload["empire"] = null;

  if (gs && room.gameTypeCode === "BUNKER" && snapshot.bunker) {
    const { allPlayerCards, roomEvents, currentVotes, stage1Votes } = snapshot.bunker;

    const mapCard = (pc: LoadedBunkerCard): BunkerCardView => ({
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
      .filter((c) => c.playerId === targetViewerId)
      .map(mapCard);

    const revealedCardsByPlayer: Record<string, BunkerCardView[]> = {};
    for (const p of room.players) {
      revealedCardsByPlayer[p.id] = allPlayerCards
        .filter((c) => c.playerId === p.id && c.isRevealed)
        .map(mapCard);
    }

    const myVote = currentVotes.find((v) => v.voterPlayerId === targetViewerId);
    const tieCandidates =
      gs.phaseCode === "BUNKER_TIEBREAK" ? tallyBunkerVotes(stage1Votes).tiedCandidateIds : [];

    const bunkerSlotsTotal = gs.bunkerSlotsTotal ?? Math.max(1, Math.floor(room.players.length / 2));
    const roundPlan = getBunkerRoundPlan(room.players.length, bunkerSlotsTotal);
    const aliveCount = room.players.filter((p) => p.isAlive).length;

    const currentRevealCard =
      gs.phaseCode === "BUNKER_SPEECH" && gs.activePlayerId
        ? allPlayerCards.find(
            (c) =>
              c.playerId === gs.activePlayerId &&
              c.isRevealed &&
              c.revealedInRound === gs.roundNumber &&
              c.card.categoryCode !== "SPECIAL_ACTION"
          ) ?? null
        : null;
    const currentRevealPlayer = currentRevealCard
      ? room.players.find((p) => p.id === currentRevealCard.playerId) ?? null
      : null;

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
      slotsTotal: bunkerSlotsTotal,
      isVotingRound: isBunkerVotingRound(gs.roundNumber, room.players.length, bunkerSlotsTotal),
      noVoteRounds: roundPlan.noVoteRounds,
      kicksRemaining: Math.max(0, aliveCount - bunkerSlotsTotal),
      categories: catalogs.bunkerCardCategories.map((c) => ({
        code: c.code,
        label: c.label,
        sortOrder: c.sortOrder,
      })),
      events: roomEvents.map((re) => ({
        id: re.id,
        roundNumber: re.roundNumber,
        title: re.event.title,
        description: re.event.description,
        impactNote: re.event.impactNote,
        isAdult: re.event.isAdult,
      })),
      revealedCardsByPlayer,
      myCards,
      currentReveal:
        currentRevealCard && currentRevealPlayer
          ? {
              playerId: currentRevealPlayer.id,
              playerNickname: currentRevealPlayer.nickname,
              card: mapCard(currentRevealCard),
            }
          : null,
      votedPlayerIds: currentVotes.map((v) => v.voterPlayerId),
      myVoteTargetId: myVote?.targetPlayerId ?? null,
      tieCandidates,
      voteCounts: null,
      lastEliminatedNickname: gs.phaseCode !== "BUNKER_RESULT" ? gs.winnerSummary : null,
    };
  }

  if (gs && room.gameTypeCode === "MAFIA" && snapshot.mafia) {
    const { roles, nominations, votes, currentNightActions, allCheckActions, prevRoundActions } =
      snapshot.mafia;
    const myRoleRow = roles.find((r) => r.playerId === targetViewerId);
    const isViewerMafia =
      myRoleRow?.roleCode === "MAFIA" ||
      myRoleRow?.roleCode === "DON" ||
      myRoleRow?.roleCode === "LAWYER";

    const mafiaAllies = isViewerMafia
      ? roles
          .filter(
            (r) =>
              (r.roleCode === "MAFIA" || r.roleCode === "DON" || r.roleCode === "LAWYER") &&
              r.playerId !== targetViewerId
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

    const myVote = votes.find((v) => v.voterPlayerId === targetViewerId);
    const myNightAction = currentNightActions.find(
      (a) => a.actorPlayerId === targetViewerId && a.actionType !== "INFO"
    );
    const lastCheckAction = allCheckActions.find((a) => a.actorPlayerId === targetViewerId);

    const lastBlockedDoctorTargetId =
      myRoleRow?.roleCode === "DOCTOR" && gs.roundNumber > 1
        ? (prevRoundActions.find((a) => a.actorPlayerId === targetViewerId)?.targetPlayerId ?? null)
        : null;

    const aliveWithRoles = room.players
      .filter((pl) => pl.isAlive)
      .map((pl) => {
        const r = roles.find((roleRow) => roleRow.playerId === pl.id);
        return { id: pl.id, roleCode: r?.roleCode ?? "CIVILIAN" };
      });
    const nightTotalActors = getRequiredMafiaNightSteps(room.playModeCode, aliveWithRoles);
    const nightDoneCount = currentNightActions.filter((a) =>
      room.playModeCode === "PASS_AND_PLAY"
        ? a.actionType !== "INFO"
        : a.actionType !== "INFO" && a.actionType !== "SLEEP"
    ).length;

    const mafiaAllyTargets =
      isViewerMafia && gs.phaseCode === "MAFIA_NIGHT" && room.playModeCode !== "PASS_AND_PLAY"
        ? currentNightActions
            .filter((a) => {
              if (a.actionType !== "KILL") return false;
              const actorRole = roles.find((r) => r.playerId === a.actorPlayerId)?.roleCode;
              return actorRole === "MAFIA" || actorRole === "DON";
            })
            .map((a) => ({
              actorId: a.actorPlayerId,
              actorNickname:
                room.players.find((pl) => pl.id === a.actorPlayerId)?.nickname ?? "Мафия",
              targetId: a.targetPlayerId,
              targetNickname:
                room.players.find((pl) => pl.id === a.targetPlayerId)?.nickname ?? "Игрок",
            }))
        : [];

    const lastWordRow =
      (gs.phaseCode === "MAFIA_LAST_WORD" || gs.phaseCode === "MAFIA_MORNING") && gs.activePlayerId
        ? room.players.find((p) => p.id === gs.activePlayerId) ?? null
        : null;

    mafia = {
      myRole: myRoleRow
        ? {
            code: myRoleRow.role.code,
            title: myRoleRow.role.title,
            team: myRoleRow.role.team,
            description: myRoleRow.role.description,
            isAdult: myRoleRow.role.isAdult,
          }
        : null,
      mafiaAllies,
      mafiaAllyTargets,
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
      nightDoneCount,
      nightTotalActors,
      morningReport: gs.phaseCode !== "MAFIA_RESULT" ? gs.winnerSummary : null,
      lastWordPlayer: lastWordRow ? { id: lastWordRow.id, nickname: lastWordRow.nickname } : null,
    };
  }

  if (gs && room.gameTypeCode === "EMPIRE" && snapshot.empire) {
    const { submissions, allegiances: allegiancesRows, rewatchVotes } = snapshot.empire;
    const mySubs = submissions.filter((s) => s.playerId === targetViewerId && !s.isBot);
    const playerSubsCount = submissions.filter((s) => !s.isBot).length;
    const wordsPerPlayer = getEmpireWordsPerPlayer(room.subModeCode);
    const subCountByPlayer = new Map<string, number>();
    for (const s of submissions) {
      if (!s.isBot && s.playerId) {
        subCountByPlayer.set(s.playerId, (subCountByPlayer.get(s.playerId) ?? 0) + 1);
      }
    }
    const submittedPlayerIds = Array.from(subCountByPlayer.entries())
      .filter(([, cnt]) => cnt >= wordsPerPlayer)
      .map(([pid]) => pid);

    const allegiances: Record<string, string> = {};
    for (const a of allegiancesRows) {
      allegiances[a.playerId] = a.emperorPlayerId;
    }

    const myRewatchVoteRow = rewatchVotes.find((v) => v.voterPlayerId === targetViewerId);
    const flashActive =
      Boolean(gs.empireFlashEndsAt) && gs.empireFlashEndsAt!.getTime() > Date.now();
    const canSeeList =
      gs.phaseCode === "EMPIRE_RESULT" ||
      (gs.phaseCode === "EMPIRE_MEMORIZE" && flashActive) ||
      (gs.phaseCode === "EMPIRE_LIVE_PLAY" && flashActive);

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
      hasSubmitted: mySubs.length >= wordsPerPlayer,
      myWord: mySubs[0]?.wordDisplay ?? null,
      myWords: mySubs.map((s) => s.wordDisplay),
      wordsPerPlayer,
      botWordsCount: room.botWordsCount,
      submittedCount: playerSubsCount,
      totalRequiredWords: room.players.length * wordsPerPlayer,
      totalPlayers: room.players.length,
      submittedPlayerIds,
      rewatchVotedPlayerIds: rewatchVotes.map((v) => v.voterPlayerId),
      flashEndsAt: gs.empireFlashEndsAt ? gs.empireFlashEndsAt.toISOString() : null,
      rewatchActive: gs.empireRewatchActive,
      rewatchYesCount: rewatchVotes.filter((v) => v.voteYes).length,
      rewatchNoCount: rewatchVotes.filter((v) => !v.voteYes).length,
      myRewatchVote: myRewatchVoteRow ? myRewatchVoteRow.voteYes : null,
      memorizeList: canSeeList
        ? submissions.map((s) => ({
            wordDisplay: s.wordDisplay,
            displayOrder: s.displayOrder ?? 0,
            isGuessed: s.isGuessed,
            ...(gs.phaseCode === "EMPIRE_RESULT" ? { isBot: s.isBot } : {}),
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

  const hostPlayerRow = room.players.find((p) => p.id === room.hostPlayerId) ?? me;
  const hostConnectionStatus = getPlayerConnectionStatus(hostPlayerRow);

  const mapPlayer = (p: (typeof room.players)[number]) => {
    const connectionStatus =
      room.playModeCode === "PASS_AND_PLAY"
        ? hostConnectionStatus
        : getPlayerConnectionStatus(p);
    return {
      id: p.id,
      nickname: p.nickname,
      avatarColor: p.avatarColor,
      seatOrder: p.seatOrder,
      isHost: p.isHost,
      isAlive: p.isAlive,
      isConnected: connectionStatus !== "offline",
      connectionStatus,
    };
  };

  const chat = buildChatAuthForPlayer({
    roomCode: room.code,
    playerId: effectivePlayer.id,
    nickname: effectivePlayer.nickname,
    avatarColor: effectivePlayer.avatarColor,
    playModeCode: room.playModeCode,
    gameTypeCode: room.gameTypeCode,
    statusCode: room.statusCode,
    phaseCode: gs?.phaseCode ?? null,
    isAlive: effectivePlayer.isAlive,
    mafiaRoleCode: mafia?.myRole?.code ?? null,
    isLastWordSpeaker:
      (gs?.phaseCode === "MAFIA_LAST_WORD" || gs?.phaseCode === "MAFIA_MORNING") &&
      gs?.activePlayerId === effectivePlayer.id,
  });

  return {
    room: {
      id: room.id,
      code: room.code,
      gameTypeCode: room.gameTypeCode as GameTypeCode,
      statusCode: room.statusCode as RoomStatusCode,
      playModeCode: room.playModeCode as PlayModeCode,
      subModeCode: (room.subModeCode as GameSubModeCode | null) ?? null,
      allowAdult: room.allowAdult,
      botWordsCount: room.botWordsCount,
      revealDurationSec: room.revealDurationSec,
      bunkerSlots: room.bunkerSlots,
      hostPlayerId: room.hostPlayerId,
      roundTimerSec: room.roundTimerSec,
      voteTimerSec: room.voteTimerSec,
    },
    me: mapPlayer(me),
    actingPlayer: mapPlayer(effectivePlayer),
    players: room.players.map(mapPlayer),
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
    subModes: catalogs.subModes.map((sm) => ({
      code: sm.code as GameSubModeCode,
      gameTypeCode: sm.gameTypeCode as GameTypeCode,
      title: sm.title,
      howItPlays: sm.howItPlays,
      phoneUsage: sm.phoneUsage,
      bestFor: sm.bestFor,
      sortOrder: sm.sortOrder,
    })),
    mafiaRolesCatalog: catalogs.mafiaRoles.map((r) => ({
      code: r.code,
      title: r.title,
      team: r.team,
      description: r.description,
      nightOrder: r.nightOrder,
      isAdult: r.isAdult,
    })),
    mafiaConfig,
    empireThemeId: gs?.empireThemeId ?? null,
    empireCustomTheme: gs?.empireCustomTheme ?? null,
    empireThemes: empireThemesRows.map((t) => ({
      id: t.id,
      title: t.title,
      description: t.description,
      exampleHint: t.exampleHint,
      isAdult: t.isAdult,
    })),
    bunker,
    mafia,
    empire,
    chat,
  };
}

/**
 * Convenience wrapper for single-player state fetches.
 */
export async function buildPlayerRoomState(
  roomId: string,
  viewerPlayerId: string,
  passViewerId?: string
): Promise<RoomStatePayload | null> {
  const snapshot = await loadRoomStateSnapshot(roomId);
  if (!snapshot) return null;
  return projectRoomStateForPlayer(snapshot, viewerPlayerId, passViewerId);
}
