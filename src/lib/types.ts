import type { ChatChannel } from "./chatRules";

export type GameTypeCode = "BUNKER" | "MAFIA" | "EMPIRE";
export type RoomStatusCode = "LOBBY" | "IN_PROGRESS" | "FINISHED";
export type PlayModeCode = "ONLINE" | "IN_PERSON" | "PASS_AND_PLAY";

export interface RoomChatConfig {
  workerUrl: string;
  token: string;
  readableChannels: ChatChannel[];
  writableChannels: ChatChannel[];
  voiceChannel: ChatChannel | null;
  defaultChannel: ChatChannel;
  phaseNotice: string | null;
}
export type GameSubModeCode =
  | "BUNKER_CLASSIC"
  | "BUNKER_HARDCORE"
  | "MAFIA_AUTO_HOST"
  | "MAFIA_ONLINE"
  | "EMPIRE_FLASH"
  | "EMPIRE_INTERACTIVE";

export type ConnectionStatus = "online" | "reconnecting" | "offline";

export interface PlayerView {
  id: string;
  nickname: string;
  avatarColor: string;
  seatOrder: number;
  isHost: boolean;
  isAlive: boolean;
  isConnected: boolean;
  connectionStatus: ConnectionStatus;
}

export interface GameSubModeCatalogItem {
  code: GameSubModeCode;
  gameTypeCode: GameTypeCode;
  title: string;
  howItPlays: string;
  phoneUsage: string;
  bestFor: string;
  sortOrder: number;
}

export interface MafiaRoleCatalogItem {
  code: string;
  title: string;
  team: string;
  description: string;
  nightOrder: number;
  isAdult: boolean;
}

export interface EmpireThemeCatalogItem {
  id: number;
  title: string;
  description: string;
  exampleHint: string;
  isAdult: boolean;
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

export interface BunkerEventView {
  id: string;
  roundNumber: number;
  title: string;
  description: string;
  impactNote: string;
  isAdult: boolean;
}

export interface BunkerCategoryView {
  code: string;
  label: string;
  sortOrder: number;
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
  isVotingRound: boolean;
  noVoteRounds: number;
  kicksRemaining: number;
  categories: BunkerCategoryView[];
  events: BunkerEventView[];
  revealedCardsByPlayer: Record<string, BunkerCardView[]>;
  myCards: BunkerCardView[];
  currentReveal: {
    playerId: string;
    playerNickname: string;
    card: BunkerCardView;
  } | null;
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
    isAdult: boolean;
  } | null;
  mafiaAllies: { id: string; nickname: string; roleTitle: string }[];
  mafiaAllyTargets: {
    actorId: string;
    actorNickname: string;
    targetId: string;
    targetNickname: string;
  }[];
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
  lastWordPlayer: { id: string; nickname: string } | null;
}

export interface EmpireSubmissionItem {
  wordDisplay: string;
  displayOrder: number;
  isGuessed: boolean;
  isBot?: boolean;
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
  myWords: string[];
  wordsPerPlayer: number;
  botWordsCount: number;
  submittedCount: number;
  totalRequiredWords: number;
  totalPlayers: number;
  submittedPlayerIds: string[];
  rewatchVotedPlayerIds: string[];
  flashEndsAt: string | null;
  rewatchActive: boolean;
  rewatchYesCount: number;
  rewatchNoCount: number;
  myRewatchVote: boolean | null;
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
    playModeCode: PlayModeCode;
    subModeCode: GameSubModeCode | null;
    allowAdult: boolean;
    botWordsCount: number;
    revealDurationSec: number;
    bunkerSlots: number | null;
    hostPlayerId: string | null;
    roundTimerSec: number;
    voteTimerSec: number;
  };
  me: PlayerView;
  actingPlayer: PlayerView;
  players: PlayerView[];
  gameState: {
    phaseCode: string;
    phaseLabel: string;
    roundNumber: number;
    activePlayerId: string | null;
    phaseEndsAt: string | null;
    winnerSummary: string | null;
  } | null;
  subModes: GameSubModeCatalogItem[];
  mafiaRolesCatalog: MafiaRoleCatalogItem[];
  mafiaConfig: Record<string, number>;
  empireThemeId: number | null;
  empireCustomTheme: string | null;
  empireThemes: EmpireThemeCatalogItem[];
  bunker: BunkerPublicState | null;
  mafia: MafiaPublicState | null;
  empire: EmpirePublicState | null;
  chat: RoomChatConfig | null;
}
