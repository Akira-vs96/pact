export type GameTypeCode = "BUNKER" | "MAFIA" | "EMPIRE";
export type RoomStatusCode = "LOBBY" | "IN_PROGRESS" | "FINISHED";

export interface PlayerView {
  id: string;
  nickname: string;
  avatarColor: string;
  seatOrder: number;
  isHost: boolean;
  isAlive: boolean;
  isConnected: boolean;
}

export interface BunkerCardView {
  id: string;
  cardId: number;
  categoryCode: string;
  categoryLabel: string;
  isMandatoryFirstRound: boolean;
  title: string;
  detail: string;
  utilityScore: number;
  actionEffectCode: string | null;
  isRevealed: boolean;
  revealedInRound: number | null;
  isUsed: boolean;
}

export interface BunkerPublicState {
  catastrophe: {
    id: number;
    title: string;
    description: string;
    severity: number;
    survivalRequirement: string;
  } | null;
  facility: {
    id: number;
    title: string;
    areaSqm: number;
    foodMonths: number;
    conditionNote: string;
    problemDescription: string;
  } | null;
  slotsTotal: number;
  revealedCardsByPlayer: Record<string, BunkerCardView[]>;
  myCards: BunkerCardView[];
  votedPlayerIds: string[];
  myVoteTargetId: string | null;
  tieCandidates: string[];
  voteCounts: Record<string, number> | null;
  lastEliminatedNickname: string | null;
}

export interface MafiaPublicState {
  myRole: {
    code: string;
    title: string;
    team: string;
    description: string;
  } | null;
  mafiaAllies: { id: string; nickname: string; roleTitle: string }[];
  roleCounts: Record<string, number>;
  nominations: { nomineeId: string; nominatorId: string }[];
  votedPlayerIds: string[];
  myVoteTargetId: string | null;
  myNightTargetId: string | null;
  myNightActionResult: string | null;
  lastBlockedDoctorTargetId: string | null;
  nightDoneCount: number;
  nightTotalActors: number;
  morningReport: string | null;
}

export interface EmpireSubmissionItem {
  wordDisplay: string;
  displayOrder: number;
  isGuessed: boolean;
}

export interface EmpirePublicState {
  theme: {
    id: number | null;
    title: string;
    description: string;
    exampleHint: string;
  } | null;
  hasSubmitted: boolean;
  myWord: string | null;
  submittedCount: number;
  totalPlayers: number;
  memorizeList: EmpireSubmissionItem[];
  remainingWords: string[];
  allegiances: Record<string, string>; // playerId -> emperorPlayerId
  lastEventNote: string | null;
}

export interface RoomStatePayload {
  room: {
    id: string;
    code: string;
    gameTypeCode: GameTypeCode;
    statusCode: RoomStatusCode;
    hostPlayerId: string | null;
    roundTimerSec: number;
  };
  me: PlayerView;
  players: PlayerView[];
  gameState: {
    phaseCode: string;
    phaseLabel: string;
    roundNumber: number;
    activePlayerId: string | null;
    phaseEndsAt: string | null;
    winnerSummary: string | null;
  } | null;
  mafiaConfig: Record<string, number>;
  empireThemeId: number | null;
  empireCustomTheme: string | null;
  empireThemes: { id: number; title: string; description: string; exampleHint: string }[];
  bunker: BunkerPublicState | null;
  mafia: MafiaPublicState | null;
  empire: EmpirePublicState | null;
}
