import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockSubModes, mockMafiaRoles, mockEmpireThemes, mockBunkerCategories } = vi.hoisted(() => ({
  mockSubModes: vi.fn(),
  mockMafiaRoles: vi.fn(),
  mockEmpireThemes: vi.fn(),
  mockBunkerCategories: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    gameSubMode: { findMany: mockSubModes },
    mafiaRole: { findMany: mockMafiaRoles },
    empireTheme: { findMany: mockEmpireThemes },
    bunkerCardCategory: { findMany: mockBunkerCategories },
  },
}));

import { clearStaticCatalogCache, getStaticCatalogs } from "../staticCatalogCache";
import { projectRoomStateForPlayer, type RoomStateSnapshot } from "../stateProjection";

function baseSnapshot(gameTypeCode: "BUNKER" | "MAFIA" | "EMPIRE", phaseCode: string): RoomStateSnapshot {
  return {
    room: {
      id: "room-1",
      code: "ABCD",
      gameTypeCode,
      statusCode: "IN_PROGRESS",
      playModeCode: "ONLINE",
      subModeCode: null,
      allowAdult: true,
      botWordsCount: 0,
      revealDurationSec: 7,
      bunkerSlots: 2,
      hostPlayerId: "p1",
      roundTimerSec: 60,
      voteTimerSec: 60,
      createdAt: new Date(),
      lastActivityAt: new Date(),
      expiresAt: new Date(Date.now() + 3600_000),
      players: [
        {
          id: "p1",
          roomId: "room-1",
          sessionToken: "tok1",
          nickname: "Алиса",
          avatarColor: "#fff",
          seatOrder: 1,
          isHost: true,
          isAlive: true,
          isConnected: true,
          joinedAt: new Date(),
          lastSeenAt: new Date(),
        },
        {
          id: "p2",
          roomId: "room-1",
          sessionToken: "tok2",
          nickname: "Боб",
          avatarColor: "#000",
          seatOrder: 2,
          isHost: false,
          isAlive: true,
          isConnected: true,
          joinedAt: new Date(),
          lastSeenAt: new Date(),
        },
      ],
      gameState: {
        roomId: "room-1",
        phaseCode,
        roundNumber: 1,
        activePlayerId: "p1",
        phaseEndsAt: null,
        bunkerCatastropheId: null,
        bunkerFacilityId: null,
        bunkerSlotsTotal: 1,
        empireThemeId: null,
        empireCustomTheme: null,
        empireRewatchCount: 0,
        empireRewatchActive: false,
        empireFlashEndsAt: null,
        winnerSummary: null,
        updatedAt: new Date(),
        phase: { code: phaseCode, gameTypeCode, label: "Фаза", stepOrder: 1 },
        bunkerCatastrophe: null,
        bunkerFacility: null,
        empireTheme: null,
      },
      mafiaConfigs: [],
    },
    catalogs: {
      subModes: [],
      mafiaRoles: [],
      empireThemes: [],
      bunkerCardCategories: [
        { code: "PROFESSION", label: "Профессия", isMandatoryFirstRound: true, sortOrder: 1 },
      ],
    },
    bunker: null,
    mafia: null,
    empire: null,
  };
}

describe("staticCatalogCache", () => {
  beforeEach(() => {
    clearStaticCatalogCache();
    vi.clearAllMocks();
    mockSubModes.mockResolvedValue([]);
    mockMafiaRoles.mockResolvedValue([]);
    mockEmpireThemes.mockResolvedValue([]);
    mockBunkerCategories.mockResolvedValue([]);
  });

  it("caches seeded catalog lookups across repeated calls until cleared", async () => {
    await getStaticCatalogs();
    await getStaticCatalogs();
    expect(mockSubModes).toHaveBeenCalledTimes(1);
    expect(mockMafiaRoles).toHaveBeenCalledTimes(1);
    expect(mockEmpireThemes).toHaveBeenCalledTimes(1);
    expect(mockBunkerCategories).toHaveBeenCalledTimes(1);

    clearStaticCatalogCache();
    await getStaticCatalogs();
    expect(mockSubModes).toHaveBeenCalledTimes(2);
  });
});

describe("projectRoomStateForPlayer privacy guarantees", () => {
  it("never leaks another player's hidden Bunker cards", () => {
    const snap = baseSnapshot("BUNKER", "BUNKER_REVEAL");
    snap.bunker = {
      allPlayerCards: [
        {
          id: "c1",
          roomId: "room-1",
          playerId: "p1",
          cardId: 1,
          isRevealed: false,
          revealedInRound: null,
          isUsed: false,
          card: {
            id: 1,
            categoryCode: "PROFESSION",
            title: "Хирург",
            detail: "Секрет Алисы",
            utilityScore: 5,
            actionEffectCode: null,
            isAdult: false,
            category: {
              code: "PROFESSION",
              label: "Профессия",
              isMandatoryFirstRound: true,
              sortOrder: 1,
            },
          },
        },
        {
          id: "c2",
          roomId: "room-1",
          playerId: "p2",
          cardId: 2,
          isRevealed: false,
          revealedInRound: null,
          isUsed: false,
          card: {
            id: 2,
            categoryCode: "PROFESSION",
            title: "Хакер",
            detail: "Секрет Боба",
            utilityScore: 4,
            actionEffectCode: null,
            isAdult: false,
            category: {
              code: "PROFESSION",
              label: "Профессия",
              isMandatoryFirstRound: true,
              sortOrder: 1,
            },
          },
        },
      ],
      roomEvents: [],
      currentVotes: [],
      stage1Votes: [],
    };

    const viewP1 = projectRoomStateForPlayer(snap, "p1");
    expect(viewP1?.bunker?.myCards.map((c) => c.title)).toEqual(["Хирург"]);
    expect(viewP1?.bunker?.revealedCardsByPlayer["p2"]).toEqual([]);
  });

  it("projects bunker.currentReveal during BUNKER_SPEECH", () => {
    const snap = baseSnapshot("BUNKER", "BUNKER_SPEECH");
    snap.bunker = {
      allPlayerCards: [
        {
          id: "c1",
          roomId: "room-1",
          playerId: "p1",
          cardId: 1,
          isRevealed: true,
          revealedInRound: 1,
          isUsed: false,
          card: {
            id: 1,
            categoryCode: "PROFESSION",
            title: "Хирург",
            detail: "Проводит сложные операции.",
            utilityScore: 5,
            actionEffectCode: null,
            isAdult: false,
            category: {
              code: "PROFESSION",
              label: "Профессия",
              isMandatoryFirstRound: true,
              sortOrder: 1,
            },
          },
        },
      ],
      roomEvents: [],
      currentVotes: [],
      stage1Votes: [],
    };

    const view = projectRoomStateForPlayer(snap, "p2");
    expect(view?.bunker?.currentReveal?.playerNickname).toBe("Алиса");
    expect(view?.bunker?.currentReveal?.card.title).toBe("Хирург");
  });

  it("projects mafia.lastWordPlayer during MAFIA_LAST_WORD", () => {
    const snap = baseSnapshot("MAFIA", "MAFIA_LAST_WORD");
    snap.room.gameState!.activePlayerId = "p2";
    snap.mafia = {
      roles: [],
      nominations: [],
      votes: [],
      currentNightActions: [],
      allCheckActions: [],
      prevRoundActions: [],
    };

    const view = projectRoomStateForPlayer(snap, "p1");
    expect(view?.mafia?.lastWordPlayer).toEqual({ id: "p2", nickname: "Боб" });
  });

  it("never leaks Mafia allies to a Civilian player", () => {
    const snap = baseSnapshot("MAFIA", "MAFIA_NIGHT");
    snap.mafia = {
      roles: [
        {
          playerId: "p1",
          roomId: "room-1",
          roleCode: "CIVILIAN",
          role: {
            code: "CIVILIAN",
            title: "Мирный",
            team: "TOWN",
            description: "Город",
            nightOrder: 99,
            isAdult: false,
          },
        },
        {
          playerId: "p2",
          roomId: "room-1",
          roleCode: "MAFIA",
          role: {
            code: "MAFIA",
            title: "Мафия",
            team: "MAFIA",
            description: "Ночь",
            nightOrder: 1,
            isAdult: false,
          },
        },
      ],
      nominations: [],
      votes: [],
      currentNightActions: [],
      allCheckActions: [],
      prevRoundActions: [],
    };

    const viewP1 = projectRoomStateForPlayer(snap, "p1");
    expect(viewP1?.mafia?.myRole?.code).toBe("CIVILIAN");
    expect(viewP1?.mafia?.mafiaAllies).toEqual([]);
    expect(viewP1?.mafia?.mafiaAllyTargets).toEqual([]);
  });

  it("never leaks unguessed Empire words during EMPIRE_SUBMIT", () => {
    const snap = baseSnapshot("EMPIRE", "EMPIRE_SUBMIT");
    snap.empire = {
      submissions: [
        {
          id: "s1",
          roomId: "room-1",
          playerId: "p1",
          wordDisplay: "Солнце",
          wordNormalized: "солнце",
          displayOrder: 1,
          isGuessed: false,
          isBot: false,
        },
        {
          id: "s2",
          roomId: "room-1",
          playerId: "p2",
          wordDisplay: "Комета",
          wordNormalized: "комета",
          displayOrder: 2,
          isGuessed: false,
          isBot: false,
        },
      ],
      allegiances: [],
      rewatchVotes: [],
    };

    const viewP1 = projectRoomStateForPlayer(snap, "p1");
    expect(viewP1?.empire?.myWords).toEqual(["Солнце"]);
    expect(viewP1?.empire?.memorizeList).toEqual([]);
    expect(viewP1?.empire?.remainingWords).toEqual([]);
  });
});
