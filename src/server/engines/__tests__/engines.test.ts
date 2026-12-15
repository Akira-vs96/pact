import { describe, expect, it } from "vitest";
import { evaluateBunkerSurvival, tallyBunkerVotes } from "../bunkerEngine";
import {
  checkMafiaWinCondition,
  getDefaultMafiaConfig,
  resolveMafiaNightActions,
} from "../mafiaEngine";
import { absorbEmpireAllegiance } from "../empireEngine";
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
    // p1, p2, p4 each have 1 vote -> tie
    expect(res.eliminatedPlayerId).toBeNull();
    expect(res.tiedCandidateIds).toHaveLength(3);
  });

  it("evaluates survival verdict against catastrophe severity", () => {
    const pass = evaluateBunkerSurvival(55, 3, 16); // threshold 49
    expect(pass.survived).toBe(true);

    const fail = evaluateBunkerSurvival(35, 3, 16);
    expect(fail.survived).toBe(false);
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

  it("checks Town, Mafia, and Maniac win conditions", () => {
    expect(
      checkMafiaWinCondition([
        { id: "1", roleCode: "CIVILIAN" },
        { id: "2", roleCode: "DOCTOR" },
      ]).winnerSummary
    ).toContain("Мирных");

    expect(
      checkMafiaWinCondition([
        { id: "1", roleCode: "MAFIA" },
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
});

describe("Empire Engine", () => {
  it("normalizes words consistently for duplicate checks", () => {
    expect(normalizeWord("  Ёжик  в   тумане ")).toBe("ежик в тумане");
  });

  it("absorbs target and all their existing vassals into conqueror empire", () => {
    const initial = {
      p1: "p1",
      p2: "p2",
      p3: "p2", // p3 is already vassal of p2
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
});
