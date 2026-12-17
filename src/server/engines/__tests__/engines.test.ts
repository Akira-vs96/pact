import { describe, expect, it } from "vitest";
import {
  BUNKER_VOTE_DURATION_SEC,
  evaluateBunkerSurvival,
  resolveBunkerSlots,
  tallyBunkerVotes,
} from "../bunkerEngine";
import {
  checkMafiaWinCondition,
  getDefaultMafiaConfig,
  getRequiredMafiaNightSteps,
  MAFIA_VOTE_DURATION_SEC,
  resolveMafiaNightActions,
  resolveMafiaNightNextPassViewerId,
} from "../mafiaEngine";
import { absorbEmpireAllegiance, getEmpireWordsPerPlayer } from "../empireEngine";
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

  it("provides balanced default role configs", () => {
    const cfg = getDefaultMafiaConfig(8);
    expect(cfg.MAFIA + cfg.DON).toBe(3);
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
