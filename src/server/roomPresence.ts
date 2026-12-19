import type { ConnectionStatus } from "@/lib/types";

export const RECONNECT_GRACE_MS = 12_000;
export const HOST_TRANSFER_MS = 30_000;
export const JOIN_GRACE_MS = 15_000;

export const MIN_PLAYERS_BY_GAME: Record<"BUNKER" | "MAFIA" | "EMPIRE", number> = {
  BUNKER: 4,
  MAFIA: 5,
  EMPIRE: 3,
};

const playerSocketsMap = new Map<string, Set<string>>();
const playerClientIdMap = new Map<string, string>();
const reconnectingSet = new Set<string>();
const graceTimers = new Map<string, NodeJS.Timeout>();
const hostTransferTimers = new Map<string, NodeJS.Timeout>();

interface RoomBans {
  clientIds: Set<string>;
  nicknames: Set<string>;
}

const roomBansMap = new Map<string, RoomBans>();
const usedEmpireBotWordsMap = new Map<string, Set<string>>();

export function registerPlayerClientId(playerId: string, clientId?: string | null) {
  const clean = clientId?.trim();
  if (clean) {
    playerClientIdMap.set(playerId, clean);
  }
}

export function getPlayerClientId(playerId: string): string | undefined {
  return playerClientIdMap.get(playerId);
}

export function registerPlayerSocket(
  playerId: string,
  socketId: string,
  clientId?: string | null
) {
  let sockets = playerSocketsMap.get(playerId);
  if (!sockets) {
    sockets = new Set<string>();
    playerSocketsMap.set(playerId, sockets);
  }
  sockets.add(socketId);

  const existingTimer = graceTimers.get(playerId);
  if (existingTimer) {
    clearTimeout(existingTimer);
    graceTimers.delete(playerId);
  }
  reconnectingSet.delete(playerId);

  if (clientId) {
    registerPlayerClientId(playerId, clientId);
  }
}

export function unregisterPlayerSocket(playerId: string, socketId: string): number {
  const sockets = playerSocketsMap.get(playerId);
  if (!sockets) return 0;
  sockets.delete(socketId);
  if (sockets.size === 0) {
    playerSocketsMap.delete(playerId);
    return 0;
  }
  return sockets.size;
}

export function getActiveSocketCount(playerId: string): number {
  return playerSocketsMap.get(playerId)?.size ?? 0;
}

export function markPlayerReconnecting(
  playerId: string,
  onOffline: () => void | Promise<void>,
  graceMs: number = RECONNECT_GRACE_MS
) {
  const existingTimer = graceTimers.get(playerId);
  if (existingTimer) {
    clearTimeout(existingTimer);
  }
  reconnectingSet.add(playerId);
  const timer = setTimeout(() => {
    graceTimers.delete(playerId);
    if (getActiveSocketCount(playerId) > 0) {
      reconnectingSet.delete(playerId);
      return;
    }
    reconnectingSet.delete(playerId);
    void onOffline();
  }, graceMs);
  graceTimers.set(playerId, timer);
}

export function clearPlayerPresence(playerId: string) {
  const existingTimer = graceTimers.get(playerId);
  if (existingTimer) {
    clearTimeout(existingTimer);
    graceTimers.delete(playerId);
  }
  reconnectingSet.delete(playerId);
  playerSocketsMap.delete(playerId);
  playerClientIdMap.delete(playerId);
}

export function getPlayerConnectionStatus(
  player: { id: string; isConnected: boolean; joinedAt: Date },
  nowMs: number = Date.now()
): ConnectionStatus {
  if ((playerSocketsMap.get(player.id)?.size ?? 0) > 0) {
    return "online";
  }
  if (reconnectingSet.has(player.id)) {
    return "reconnecting";
  }
  if (player.isConnected && nowMs - player.joinedAt.getTime() < JOIN_GRACE_MS) {
    return "online";
  }
  return "offline";
}

export function scheduleHostTransfer(
  roomId: string,
  onTransfer: () => void | Promise<void>,
  delayMs: number = HOST_TRANSFER_MS
) {
  cancelHostTransfer(roomId);
  const timer = setTimeout(() => {
    hostTransferTimers.delete(roomId);
    void onTransfer();
  }, delayMs);
  hostTransferTimers.set(roomId, timer);
}

export function cancelHostTransfer(roomId: string) {
  const existing = hostTransferTimers.get(roomId);
  if (existing) {
    clearTimeout(existing);
    hostTransferTimers.delete(roomId);
  }
}

export function banPlayerFromRoom(
  roomId: string,
  opts: { clientId?: string | null; nickname?: string | null }
) {
  let bans = roomBansMap.get(roomId);
  if (!bans) {
    bans = { clientIds: new Set<string>(), nicknames: new Set<string>() };
    roomBansMap.set(roomId, bans);
  }
  const cleanClientId = opts.clientId?.trim();
  if (cleanClientId) {
    bans.clientIds.add(cleanClientId);
  }
  const cleanNick = opts.nickname?.trim().toLowerCase();
  if (cleanNick) {
    bans.nicknames.add(cleanNick);
  }
}

export function isBannedFromRoom(
  roomId: string,
  opts: { clientId?: string | null; nickname?: string | null }
): boolean {
  const bans = roomBansMap.get(roomId);
  if (!bans) return false;
  const cleanClientId = opts.clientId?.trim();
  if (cleanClientId && bans.clientIds.has(cleanClientId)) {
    return true;
  }
  const cleanNick = opts.nickname?.trim().toLowerCase();
  if (cleanNick && bans.nicknames.has(cleanNick)) {
    return true;
  }
  return false;
}

export function getUsedEmpireBotWords(roomId: string): Set<string> {
  const existing = usedEmpireBotWordsMap.get(roomId);
  return existing ? new Set(existing) : new Set<string>();
}

export function recordUsedEmpireBotWords(roomId: string, normalizedWords: string[]) {
  if (normalizedWords.length === 0) return;
  let used = usedEmpireBotWordsMap.get(roomId);
  if (!used) {
    used = new Set<string>();
    usedEmpireBotWordsMap.set(roomId, used);
  }
  for (const w of normalizedWords) {
    used.add(w);
  }
}

export function resetUsedEmpireBotWords(roomId: string) {
  usedEmpireBotWordsMap.delete(roomId);
}

export function clearRoomPresence(roomId: string, playerIds?: string[]) {
  cancelHostTransfer(roomId);
  roomBansMap.delete(roomId);
  usedEmpireBotWordsMap.delete(roomId);
  if (playerIds) {
    for (const pid of playerIds) {
      clearPlayerPresence(pid);
    }
  }
}
