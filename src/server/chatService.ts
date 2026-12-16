import { createHmac, timingSafeEqual } from "node:crypto";
import { computeChatPermissions, type ChatChannel, type ChatPermissionInput } from "@/lib/chatRules";
import type { RoomChatConfig } from "@/lib/types";

export interface ChatTokenPayload {
  roomCode: string;
  playerId: string;
  nickname: string;
  avatarColor: string;
  playModeCode: string;
  readableChannels: ChatChannel[];
  writableChannels: ChatChannel[];
  voiceChannel: ChatChannel | null;
  exp: number;
}

const TOKEN_TTL_SECONDS = 3600;

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(b64url: string): Buffer {
  const padded = b64url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64url.length + 3) % 4);
  return Buffer.from(padded, "base64");
}

export function signChatToken(payload: ChatTokenPayload, secret: string): string {
  const bodyB64 = toBase64Url(JSON.stringify(payload));
  const sig = createHmac("sha256", secret).update(bodyB64).digest();
  return `${bodyB64}.${toBase64Url(sig)}`;
}

export function verifyChatToken(token: string, secret: string): ChatTokenPayload | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [bodyB64, sigB64] = parts;
    if (!bodyB64 || !sigB64) return null;

    const expectedSig = createHmac("sha256", secret).update(bodyB64).digest();
    const providedSig = fromBase64Url(sigB64);
    if (expectedSig.length !== providedSig.length || !timingSafeEqual(expectedSig, providedSig)) {
      return null;
    }

    const payload = JSON.parse(fromBase64Url(bodyB64).toString("utf8")) as ChatTokenPayload;
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp < nowSec) return null;
    if (payload.playModeCode !== "ONLINE") return null;

    return payload;
  } catch {
    return null;
  }
}

export function buildChatAuthForPlayer(
  input: ChatPermissionInput & {
    roomCode: string;
    playerId: string;
    nickname: string;
    avatarColor: string;
  }
): RoomChatConfig | null {
  const perms = computeChatPermissions(input);
  if (!perms.enabled) return null;

  const workerUrl = process.env.CLOUDFLARE_CHAT_URL?.replace(/\/+$/, "");
  const secret = process.env.CLOUDFLARE_CHAT_SECRET;
  if (!workerUrl || !secret) return null;

  const token = signChatToken(
    {
      roomCode: input.roomCode.toUpperCase(),
      playerId: input.playerId,
      nickname: input.nickname,
      avatarColor: input.avatarColor,
      playModeCode: input.playModeCode,
      readableChannels: perms.readableChannels,
      writableChannels: perms.writableChannels,
      voiceChannel: perms.voiceChannel,
      exp: Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS,
    },
    secret
  );

  return {
    workerUrl,
    token,
    readableChannels: perms.readableChannels,
    writableChannels: perms.writableChannels,
    voiceChannel: perms.voiceChannel,
    defaultChannel: perms.defaultChannel,
    phaseNotice: perms.phaseNotice,
  };
}

export async function purgeRoomChatInCloudflare(
  roomCode: string,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  const workerUrl = process.env.CLOUDFLARE_CHAT_URL?.replace(/\/+$/, "");
  const secret = process.env.CLOUDFLARE_CHAT_SECRET;
  if (!workerUrl || !secret) return false;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetchImpl(`${workerUrl}/api/rooms/${roomCode.toUpperCase()}/purge`, {
      method: "DELETE",
      headers: {
        "X-Pact-Secret": secret,
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      console.error(`[ChatPurge] Worker returned ${res.status} for room ${roomCode}`);
      return false;
    }
    return true;
  } catch (err) {
    console.error(`[ChatPurge] Failed to purge room ${roomCode} in Cloudflare:`, err);
    return false;
  } finally {
    clearTimeout(timer);
  }
}
