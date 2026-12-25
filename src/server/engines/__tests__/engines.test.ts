import { describe, expect, it } from "vitest";
import {
  BUNKER_DISCUSS_DURATION_SEC,
  BUNKER_VOTE_DURATION_SEC,
  computeBunkerTimerEnd,
  evaluateBunkerSurvival,
  getBunkerRoundPlan,
  isBunkerVotingRound,
  recalculateBunkerSlotsOnKick,
  resolveBunkerSlots,
  resolveBunkerVoteDurationSec,
  tallyBunkerVotes,
} from "../bunkerEngine";
import {
  checkMafiaWinCondition,
  getDefaultMafiaConfig,
  getRequiredMafiaNightSteps,
  MAFIA_LAST_WORD_DURATION_SEC,
  MAFIA_VOTE_DURATION_SEC,
  resolveMafiaNightActions,
  resolveMafiaNightNextPassViewerId,
} from "../mafiaEngine";
import {
  absorbEmpireAllegiance,
  getEmpireWordsPerPlayer,
  reassignEmpireVassalsOnKick,
  selectEmpireBotWords,
} from "../empireEngine";
import {
  banPlayerFromRoom,
  clearPlayerPresence,
  clearRoomPresence,
  getPlayerConnectionStatus,
  isBannedFromRoom,
  markPlayerReconnecting,
  registerPlayerSocket,
  unregisterPlayerSocket,
} from "../../roomPresence";
import { EMPIRE_BOT_WORDS_SEED, EMPIRE_THEMES_SEED } from "../../../../prisma/seedData/empireData";
import { normalizeWord } from "../helpers";
import { buildExpiredRoomsWhere } from "../../cleanup";

describe("Bunker Engine", () => {
  it("tallies votes and detects a single eliminated player", () => {
    const res = tallyBunkerVotes([
      { voterPlayerId: "p1", targetPlayerId: "p3" },
      { voterPlayerId: "p2", targetPlayerId: "p3" },
      { voterPlayerId: "p3", targetPlayerId: "p1" },
    ]);
    expect(res.eliminatedPlayerId).toBe("p3");
    expect(res.tiedCandidateIds).toEqual([]);
  });

  it("detects a tie for Bunker tiebreak", () => {
    const res = tallyBunkerVotes([
      { voterPlayerId: "p1", targetPlayerId: "p2" },
      { voterPlayerId: "p2", targetPlayerId: "p1" },
      { voterPlayerId: "p3", targetPlayerId: "p4" },
    ]);
    expect(res.eliminatedPlayerId).toBeNull();
    expect(res.tiedCandidateIds).toHaveLength(3);
  });

  it("evaluates survival verdict against catastrophe severity", () => {
    const pass = evaluateBunkerSurvival(55, 3, 16);
    expect(pass.survived).toBe(true);

    const fail = evaluateBunkerSurvival(35, 3, 16);
    expect(fail.survived).toBe(false);
  });

  it("resolves Bunker slots with default half, custom value, and player-count clamping", () => {
    expect(resolveBunkerSlots(8, null)).toBe(4);
    expect(resolveBunkerSlots(7, undefined)).toBe(3);
    expect(resolveBunkerSlots(8, 2)).toBe(2);
    expect(resolveBunkerSlots(4, 8)).toBe(3);
  });

  it("handles empty votes cleanly in tallyBunkerVotes", () => {
    expect(tallyBunkerVotes([])).toEqual({
      eliminatedPlayerId: null,
      tiedCandidateIds: [],
      counts: {},
    });
  });

  it("builds adaptive Bunker round plans for 4..16 players and custom slots", () => {
    const p4 = getBunkerRoundPlan(4, null);
    expect(p4).toMatchObject({ totalPlayers: 4, slotsTotal: 2, kicksNeeded: 2, noVoteRounds: 2, plannedRounds: 4 });
    expect(isBunkerVotingRound(1, 4, 2)).toBe(false);
    expect(isBunkerVotingRound(2, 4, 2)).toBe(false);
    expect(isBunkerVotingRound(3, 4, 2)).toBe(true);
    expect(isBunkerVotingRound(4, 4, 2)).toBe(true);

    const p4Custom3 = getBunkerRoundPlan(4, 3);
    expect(p4Custom3).toMatchObject({ slotsTotal: 3, kicksNeeded: 1, noVoteRounds: 3, plannedRounds: 4 });
    expect(isBunkerVotingRound(3, 4, 3)).toBe(false);
    expect(isBunkerVotingRound(4, 4, 3)).toBe(true);

    const p5 = getBunkerRoundPlan(5, null);
    expect(p5).toMatchObject({ slotsTotal: 2, kicksNeeded: 3, noVoteRounds: 1, plannedRounds: 4 });
    expect(isBunkerVotingRound(1, 5, 2)).toBe(false);
    expect(isBunkerVotingRound(2, 5, 2)).toBe(true);

    const p8 = getBunkerRoundPlan(8, null);
    expect(p8).toMatchObject({ slotsTotal: 4, kicksNeeded: 4, noVoteRounds: 1, plannedRounds: 5 });

    const p12 = getBunkerRoundPlan(12, null);
    expect(p12).toMatchObject({ slotsTotal: 6, kicksNeeded: 6, noVoteRounds: 1, plannedRounds: 7 });

    const p14 = getBunkerRoundPlan(14, null);
    expect(p14).toMatchObject({ slotsTotal: 7, kicksNeeded: 7, noVoteRounds: 0, plannedRounds: 7 });
    expect(isBunkerVotingRound(1, 14, 7)).toBe(true);
  });

  it("supports 'no timer' mode and vote/discuss/last-word durations", () => {
    expect(computeBunkerTimerEnd(0, "IN_PERSON")).toBeNull();
    expect(computeBunkerTimerEnd(60, "PASS_AND_PLAY")).toBeNull();
    expect(computeBunkerTimerEnd(45, "ONLINE")).toBeInstanceOf(Date);
    expect(resolveBunkerVoteDurationSec(90)).toBe(90);
    expect(resolveBunkerVoteDurationSec(0)).toBe(BUNKER_VOTE_DURATION_SEC);
    expect(BUNKER_DISCUSS_DURATION_SEC).toBe(45);
    expect(MAFIA_LAST_WORD_DURATION_SEC).toBe(25);
  });
});

describe("Mafia Engine", () => {
  it("resolves night actions with Doctor save and Commissioner check", () => {
    const res = resolveMafiaNightActions(
      [
        { actorPlayerId: "maf1", targetPlayerId: "civ1", roleCode: "MAFIA" },
        { actorPlayerId: "doc1", targetPlayerId: "civ1", roleCode: "DOCTOR" },
        { actorPlayerId: "com1", targetPlayerId: "maf1", roleCode: "COMMISSIONER" },
      ],
      { maf1: "MAFIA", doc1: "DOCTOR", com1: "COMMISSIONER", civ1: "CIVILIAN" },
      { maf1: "Борис", doc1: "Анна", com1: "Иван", civ1: "Олег" }
    );

    expect(res.killedPlayerIds).toEqual([]);
    expect(res.savedPlayerIds).toEqual(["civ1"]);
    expect(res.checkNotes[0]?.note).toContain("МАФИИ");
  });

  it("checks Town, Mafia, Lawyer, and Maniac win conditions", () => {
    expect(
      checkMafiaWinCondition([
        { id: "1", roleCode: "CIVILIAN" },
        { id: "2", roleCode: "DOCTOR" },
      ]).winnerSummary
    ).toContain("Мирных");

    expect(
      checkMafiaWinCondition([
        { id: "1", roleCode: "LAWYER" },
        { id: "2", roleCode: "CIVILIAN" },
      ]).winnerSummary
    ).toContain("Мафии");

    expect(
      checkMafiaWinCondition([
        { id: "1", roleCode: "MANIAC" },
        { id: "2", roleCode: "CIVILIAN" },
      ]).winnerSummary
    ).toContain("Маньяка");
  });

  it("provides balanced default role configs for 5..16 players that never end on Night 1", () => {
    expect(getDefaultMafiaConfig(5)).toMatchObject({ MAFIA: 1, DON: 0, COMMISSIONER: 1, DOCTOR: 0, MANIAC: 0 });
    expect(getDefaultMafiaConfig(6)).toMatchObject({ MAFIA: 1, DON: 0, COMMISSIONER: 1, DOCTOR: 1, MANIAC: 0 });
    expect(getDefaultMafiaConfig(7)).toMatchObject({ MAFIA: 1, DON: 1, COMMISSIONER: 1, DOCTOR: 1, MANIAC: 0 });
    expect(getDefaultMafiaConfig(8)).toMatchObject({ MAFIA: 1, DON: 1, COMMISSIONER: 1, DOCTOR: 1, MANIAC: 0 });
    expect(getDefaultMafiaConfig(10)).toMatchObject({ MAFIA: 2, DON: 1, COMMISSIONER: 1, DOCTOR: 1, MANIAC: 0 });
    expect(getDefaultMafiaConfig(12)).toMatchObject({ MAFIA: 2, DON: 1, COMMISSIONER: 1, DOCTOR: 1, MANIAC: 1 });
    expect(getDefaultMafiaConfig(14)).toMatchObject({ MAFIA: 3, DON: 1, COMMISSIONER: 1, DOCTOR: 1, MANIAC: 1 });

    for (let n = 5; n <= 16; n++) {
      const cfg = getDefaultMafiaConfig(n);
      const mafiaCount = cfg.MAFIA + cfg.DON + cfg.LAWYER;
      const townCount = n - mafiaCount - cfg.MANIAC;
      expect(mafiaCount).toBeGreaterThanOrEqual(1);
      expect(townCount).toBeGreaterThan(mafiaCount);
      // Even after 1 wrong day lynch + 1 night kill (2 town lost), Mafia must not win on Night 1
      expect(townCount - 2).toBeGreaterThan(mafiaCount);
    }
  });

  it("handles Mafia night tiebreak in favor of Don and Doctor saving Werewolf", () => {
    const tieRes = resolveMafiaNightActions(
      [
        { actorPlayerId: "maf1", targetPlayerId: "civ1", roleCode: "MAFIA" },
        { actorPlayerId: "don1", targetPlayerId: "civ2", roleCode: "DON" },
      ],
      { maf1: "MAFIA", don1: "DON", civ1: "CIVILIAN", civ2: "CIVILIAN" },
      { maf1: "Борис", don1: "Виктор", civ1: "Олег", civ2: "Пётр" },
      () => 0
    );
    expect(tieRes.killedPlayerIds).toEqual(["civ2"]);

    const saveWolfRes = resolveMafiaNightActions(
      [
        { actorPlayerId: "maf1", targetPlayerId: "wolf1", roleCode: "MAFIA" },
        { actorPlayerId: "doc1", targetPlayerId: "wolf1", roleCode: "DOCTOR" },
      ],
      { maf1: "MAFIA", doc1: "DOCTOR", wolf1: "WEREWOLF" },
      { maf1: "Борис", doc1: "Анна", wolf1: "Дима" }
    );
    expect(saveWolfRes.killedPlayerIds).toEqual([]);
    expect(saveWolfRes.transformedPlayerIds).toEqual([]);
    expect(saveWolfRes.savedPlayerIds).toEqual(["wolf1"]);
  });

  it("handles simultaneous Mafia and Maniac attacks and 3-way win conditions", () => {
    const bothKillSame = resolveMafiaNightActions(
      [
        { actorPlayerId: "maf1", targetPlayerId: "civ1", roleCode: "MAFIA" },
        { actorPlayerId: "man1", targetPlayerId: "civ1", roleCode: "MANIAC" },
      ],
      { maf1: "MAFIA", man1: "MANIAC", civ1: "CIVILIAN" },
      { maf1: "Борис", man1: "Сергей", civ1: "Олег" }
    );
    expect(bothKillSame.killedPlayerIds).toEqual(["civ1"]);

    expect(checkMafiaWinCondition([]).finished).toBe(true);
    expect(checkMafiaWinCondition([]).winnerSummary).toContain("Ничья");

    expect(
      checkMafiaWinCondition([
        { id: "1", roleCode: "MAFIA" },
        { id: "2", roleCode: "DON" },
        { id: "3", roleCode: "MANIAC" },
        { id: "4", roleCode: "CIVILIAN" },
      ]).finished
    ).toBe(false);
  });

  it("handles 18+ roles: Courtesan block, Lawyer alibi, and Werewolf conversion", () => {
    const res = resolveMafiaNightActions(
      [
        { actorPlayerId: "court1", targetPlayerId: "doc1", roleCode: "COURTESAN" },
        { actorPlayerId: "doc1", targetPlayerId: "wolf1", roleCode: "DOCTOR" },
        { actorPlayerId: "law1", targetPlayerId: "maf1", roleCode: "LAWYER" },
        { actorPlayerId: "com1", targetPlayerId: "maf1", roleCode: "COMMISSIONER" },
        { actorPlayerId: "maf1", targetPlayerId: "wolf1", roleCode: "MAFIA" },
      ],
      {
        court1: "COURTESAN",
        doc1: "DOCTOR",
        law1: "LAWYER",
        com1: "COMMISSIONER",
        maf1: "MAFIA",
        wolf1: "WEREWOLF",
      },
      {
        court1: "Катя",
        doc1: "Анна",
        law1: "Олег",
        com1: "Иван",
        maf1: "Борис",
        wolf1: "Дима",
      }
    );

    expect(res.blockedPlayerIds).toContain("doc1");
    expect(res.killedPlayerIds).toEqual([]);
    expect(res.transformedPlayerIds).toEqual(["wolf1"]);
    const comNote = res.checkNotes.find((n) => n.actorPlayerId === "com1");
    expect(comNote?.note).toContain("не относится к мафии");
  });

  it("cycles PASS_AND_PLAY night viewer through all 5 alive players including Civilians and Werewolf", () => {
    const aliveIds = ["p1", "p2", "p3", "p4", "p5"];
    expect(resolveMafiaNightNextPassViewerId(aliveIds, [])).toBe("p1");
    expect(resolveMafiaNightNextPassViewerId(aliveIds, ["p1"])).toBe("p2");
    expect(resolveMafiaNightNextPassViewerId(aliveIds, ["p1", "p2"])).toBe("p3");
    expect(resolveMafiaNightNextPassViewerId(aliveIds, ["p1", "p2", "p3"])).toBe("p4");
    expect(resolveMafiaNightNextPassViewerId(aliveIds, ["p1", "p2", "p3", "p4"])).toBe("p5");
    expect(resolveMafiaNightNextPassViewerId(aliveIds, aliveIds)).toBe("p1");
  });

  it("requires all alive players at night in PASS_AND_PLAY and only active roles in ONLINE/IN_PERSON", () => {
    const alivePlayers = [
      { id: "p1", roleCode: "MAFIA" },
      { id: "p2", roleCode: "COMMISSIONER" },
      { id: "p3", roleCode: "DOCTOR" },
      { id: "p4", roleCode: "CIVILIAN" },
      { id: "p5", roleCode: "WEREWOLF" },
    ];
    expect(getRequiredMafiaNightSteps("PASS_AND_PLAY", alivePlayers)).toBe(5);
    expect(getRequiredMafiaNightSteps("ONLINE", alivePlayers)).toBe(3);
    expect(getRequiredMafiaNightSteps("IN_PERSON", alivePlayers)).toBe(3);
  });

  it("does not emit a false blocked note when Courtesan targets a sleeping Civilian", () => {
    const res = resolveMafiaNightActions(
      [
        { actorPlayerId: "court1", targetPlayerId: "civ1", roleCode: "COURTESAN" },
        { actorPlayerId: "civ1", targetPlayerId: "civ1", roleCode: "CIVILIAN" },
      ],
      { court1: "COURTESAN", civ1: "CIVILIAN" },
      { court1: "Катя", civ1: "Олег" }
    );
    expect(res.blockedPlayerIds).toContain("civ1");
    expect(res.checkNotes.find((n) => n.actorPlayerId === "civ1")).toBeUndefined();
  });
});

describe("Empire Engine", () => {
  it("normalizes words consistently for duplicate checks", () => {
    expect(normalizeWord("  Ёжик  в   тумане ")).toBe("ежик в тумане");
  });

  it("absorbs target and all their existing vassals into conqueror empire", () => {
    const initial = {
      p1: "p1",
      p2: "p2",
      p3: "p2",
      p4: "p4",
    };
    const next = absorbEmpireAllegiance(initial, "p1", "p3");
    expect(next).toEqual({
      p1: "p1",
      p2: "p1",
      p3: "p1",
      p4: "p4",
    });
  });

  it("always requires 1 word per player in Empire", () => {
    expect(getEmpireWordsPerPlayer("EMPIRE_FLASH")).toBe(1);
    expect(getEmpireWordsPerPlayer("EMPIRE_INTERACTIVE")).toBe(1);
    expect(getEmpireWordsPerPlayer(null)).toBe(1);
  });

  it("selects unique bot words strictly from the given pool and clamps safely", () => {
    const pool = [
      { wordDisplay: "Япония", wordNormalized: "япония" },
      { wordDisplay: "Перу", wordNormalized: "перу" },
      { wordDisplay: "Перу ", wordNormalized: "перу" },
      { wordDisplay: "Исландия", wordNormalized: "исландия" },
    ];
    const existing = new Set(["япония"]);
    const picked = selectEmpireBotWords(pool, existing, 5);
    expect(picked).toHaveLength(2);
    expect(picked.map((p) => p.wordNormalized).sort()).toEqual(["исландия", "перу"]);
    expect(selectEmpireBotWords(pool, existing, 0)).toEqual([]);
  });

  it("ships 55+ unique on-theme bot words for every Empire theme with no orphans or mismatches", () => {
    const themeMap = new Map(EMPIRE_THEMES_SEED.map((t) => [t.title, t]));
    const counts = new Map<string, number>();
    const seen = new Set<string>();
    for (const t of EMPIRE_THEMES_SEED) counts.set(t.title, 0);

    for (const bw of EMPIRE_BOT_WORDS_SEED) {
      const normalized = normalizeWord(bw.wordDisplay);
      expect(bw.wordDisplay.trim().length).toBeGreaterThanOrEqual(2);
      expect(bw.wordDisplay.trim().length).toBeLessThanOrEqual(80);

      const bucket = bw.themeTitle ?? (bw.isAdult ? "<NULL_ADULT>" : "<NULL_NORMAL>");
      const key = `${bucket}::${normalized}`;
      expect(seen.has(key)).toBe(false);
      seen.add(key);

      if (bw.themeTitle !== null) {
        const theme = themeMap.get(bw.themeTitle);
        expect(theme).toBeDefined();
        expect(bw.isAdult).toBe(theme!.isAdult);
        counts.set(bw.themeTitle, (counts.get(bw.themeTitle) ?? 0) + 1);
        if (bw.themeTitle === "Слова на букву «К»") {
          expect(normalized.startsWith("к")).toBe(true);
        }
      }
    }

    for (const [title, count] of counts.entries()) {
      expect(count, `Theme "${title}" has only ${count} words`).toBeGreaterThanOrEqual(55);
    }
  });
});

describe("Auto-Cleanup TTL", () => {
  it("builds 24h expiry and 3h inactivity filter", () => {
    const now = new Date("2026-12-16T12:00:00Z");
    const where = buildExpiredRoomsWhere(now);
    expect(where.OR).toHaveLength(2);
    expect(where.OR[0]).toEqual({ expiresAt: { lt: now } });
    expect(where.OR[1]).toEqual({
      lastActivityAt: { lt: new Date("2026-12-16T09:00:00Z") },
    });
  });

  it("enforces 60-second voting deadlines for Mafia and Bunker", () => {
    expect(MAFIA_VOTE_DURATION_SEC).toBe(60);
    expect(BUNKER_VOTE_DURATION_SEC).toBe(60);
  });
});

describe("Presence, Kick Bans & In-Game Kick Helpers", () => {
  it("tracks online, reconnecting, and offline status with multi-socket safety", () => {
    const pid = "test-player-status-1";
    const oldJoin = new Date(Date.now() - 60_000);
    clearPlayerPresence(pid);

    expect(getPlayerConnectionStatus({ id: pid, isConnected: false, joinedAt: oldJoin })).toBe(
      "offline"
    );

    registerPlayerSocket(pid, "sock-a");
    registerPlayerSocket(pid, "sock-b");
    expect(getPlayerConnectionStatus({ id: pid, isConnected: true, joinedAt: oldJoin })).toBe(
      "online"
    );

    expect(unregisterPlayerSocket(pid, "sock-a")).toBe(1);
    expect(getPlayerConnectionStatus({ id: pid, isConnected: true, joinedAt: oldJoin })).toBe(
      "online"
    );

    expect(unregisterPlayerSocket(pid, "sock-b")).toBe(0);
    markPlayerReconnecting(pid, () => {}, 60_000);
    expect(getPlayerConnectionStatus({ id: pid, isConnected: true, joinedAt: oldJoin })).toBe(
      "reconnecting"
    );

    registerPlayerSocket(pid, "sock-c");
    expect(getPlayerConnectionStatus({ id: pid, isConnected: true, joinedAt: oldJoin })).toBe(
      "online"
    );

    clearPlayerPresence(pid);
  });

  it("bans kicked players by clientId and case-insensitive nickname per room", () => {
    const roomId = "test-room-ban-1";
    clearRoomPresence(roomId);

    banPlayerFromRoom(roomId, { clientId: "cid-123", nickname: "Алекс" });
    expect(isBannedFromRoom(roomId, { clientId: "cid-123" })).toBe(true);
    expect(isBannedFromRoom(roomId, { nickname: "  алекс " })).toBe(true);
    expect(isBannedFromRoom(roomId, { clientId: "cid-999", nickname: "Мария" })).toBe(false);
    expect(isBannedFromRoom("other-room", { clientId: "cid-123", nickname: "Алекс" })).toBe(false);

    clearRoomPresence(roomId);
  });

  it("recalculates Bunker slots safely on kick", () => {
    expect(recalculateBunkerSlotsOnKick(5, 3)).toBe(3);
    expect(recalculateBunkerSlotsOnKick(3, 3)).toBe(2);
    expect(recalculateBunkerSlotsOnKick(2, 4)).toBe(1);
    expect(recalculateBunkerSlotsOnKick(1, 2)).toBe(1);
  });

  it("reassigns Empire vassals when an Emperor is kicked", () => {
    const res = reassignEmpireVassalsOnKick(
      { emp: "emp", v1: "emp", v2: "emp", other: "other" },
      "emp",
      ["v1", "v2", "other"]
    );
    expect(res.promotedEmperorId).toBe("v1");
    expect(res.nextAllegiances).toEqual({
      v1: "v1",
      v2: "v1",
      other: "other",
    });

    const vassalKick = reassignEmpireVassalsOnKick(
      { emp: "emp", v1: "emp", other: "other" },
      "v1",
      ["emp", "other"]
    );
    expect(vassalKick.promotedEmperorId).toBeNull();
    expect(vassalKick.nextAllegiances).toEqual({ emp: "emp", other: "other" });
  });

  it("avoids repeating previously used Empire bot words until pool is exhausted", () => {
    const pool = [
      { wordDisplay: "Альфа", wordNormalized: "альфа" },
      { wordDisplay: "Бета", wordNormalized: "бета" },
      { wordDisplay: "Гамма", wordNormalized: "гамма" },
    ];
    const used = new Set(["альфа", "бета"]);
    const picked = selectEmpireBotWords(pool, new Set(), 1, used);
    expect(picked).toEqual([{ wordDisplay: "Гамма", wordNormalized: "гамма" }]);

    const wrapped = selectEmpireBotWords(pool, new Set(), 2, used);
    expect(wrapped).toHaveLength(2);
    expect(wrapped[0].wordNormalized).toBe("гамма");
  });

  it("detects Mafia win immediately after kicking last mafia or lowering town count", () => {
    expect(
      checkMafiaWinCondition([
        { id: "c1", roleCode: "CIVILIAN" },
        { id: "c2", roleCode: "COMMISSIONER" },
      ]).finished
    ).toBe(true);
    expect(
      checkMafiaWinCondition([
        { id: "m1", roleCode: "MAFIA" },
        { id: "c1", roleCode: "CIVILIAN" },
      ]).finished
    ).toBe(true);
  });
});
