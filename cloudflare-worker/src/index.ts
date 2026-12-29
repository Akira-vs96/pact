import { DurableObject } from "cloudflare:workers";
import {
  normalizeAllowedVoiceMime,
  parseMessagesLimit,
  resolveCorsOrigin,
  voiceExtensionForMime,
} from "./validation";

export type ChatChannel = "GENERAL" | "MAFIA" | "DEAD";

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

export interface ChatMessageDTO {
  id: string;
  roomCode: string;
  channel: ChatChannel;
  playerId: string;
  nickname: string;
  avatarColor: string;
  kind: "TEXT" | "VOICE";
  textContent: string | null;
  voiceUrl: string | null;
  voiceMime: string | null;
  voiceDurationMs: number | null;
  createdAt: number;
}

export interface VoicePeerDTO {
  playerId: string;
  nickname: string;
  avatarColor: string;
  voiceChannel: ChatChannel;
  sessionId: string | null;
  trackName: string | null;
  muted: boolean;
  speaking: boolean;
}

interface WsAttachment {
  roomCode: string;
  playerId: string;
  nickname: string;
  avatarColor: string;
  readableChannels: ChatChannel[];
  voiceChannel: ChatChannel | null;
  sessionId: string | null;
  trackName: string | null;
  muted: boolean;
  speaking: boolean;
}

export interface Env {
  CHAT_DB: D1Database;
  VOICE_BUCKET: R2Bucket;
  CHAT_ROOM: DurableObjectNamespace<ChatRoomDO>;
  CHAT_SECRET: string;
  ALLOWED_ORIGINS?: string;
  CALLS_ENABLED?: string;
  CALLS_APP_ID?: string;
  CALLS_APP_SECRET?: string;
}

const VALID_CHANNELS = new Set<ChatChannel>(["GENERAL", "MAFIA", "DEAD"]);
const MAX_TEXT_LENGTH = 500;
const MAX_VOICE_BYTES = 2 * 1024 * 1024;
export const MAX_VOICE_BUCKET_BYTES = 500_000_000; // 500 MB decimal hard cap for pact-voice-notes
const MAX_VOICE_DURATION_MS = 35_000;
const TTL_SECONDS = 86_400;

const RATE_LIMIT_WINDOW_MS = 60_000;
const MSG_RATE_LIMIT_MAX = 20;
const VOICE_RATE_LIMIT_MAX = 5;
const CALLS_RATE_LIMIT_MAX = 10;
const MAX_CALLS_SESSIONS_PER_ROOM = 12;
const CALLS_SESSION_TTL_MS = 60 * 60 * 1000;
const MAX_RATE_KEYS = 2_000;

const rateLimitHits = new Map<string, number[]>();
const roomCallsSessions = new Map<string, number[]>();

export function _resetWorkerRateLimitsForTests() {
  rateLimitHits.clear();
  roomCallsSessions.clear();
}

export function isCallsEnabled(env: Pick<Env, "CALLS_ENABLED" | "CALLS_APP_ID" | "CALLS_APP_SECRET">): boolean {
  return env.CALLS_ENABLED === "true" && Boolean(env.CALLS_APP_ID && env.CALLS_APP_SECRET);
}

function checkWorkerRateLimit(key: string, max: number, windowMs = RATE_LIMIT_WINDOW_MS): { allowed: boolean; retryAfter: number } {
  const now = Date.now();
  if (rateLimitHits.size >= MAX_RATE_KEYS && !rateLimitHits.has(key)) {
    for (const [k, ts] of rateLimitHits) {
      const recent = ts.filter((t) => now - t < windowMs);
      if (recent.length === 0) rateLimitHits.delete(k);
      else rateLimitHits.set(k, recent);
    }
    if (rateLimitHits.size >= MAX_RATE_KEYS) {
      const firstKey = rateLimitHits.keys().next().value;
      if (firstKey !== undefined) rateLimitHits.delete(firstKey);
    }
  }
  const recent = (rateLimitHits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= max) {
    const retryAfter = Math.max(1, Math.ceil((windowMs - (now - recent[0])) / 1000));
    return { allowed: false, retryAfter };
  }
  recent.push(now);
  rateLimitHits.set(key, recent);
  return { allowed: true, retryAfter: 0 };
}

function allowRoomCallsSession(roomCode: string): boolean {
  const now = Date.now();
  const recent = (roomCallsSessions.get(roomCode) ?? []).filter((t) => now - t < CALLS_SESSION_TTL_MS);
  if (recent.length >= MAX_CALLS_SESSIONS_PER_ROOM) {
    roomCallsSessions.set(roomCode, recent);
    return false;
  }
  recent.push(now);
  roomCallsSessions.set(roomCode, recent);
  return true;
}

function rateLimitResponse(message: string, retryAfter: number, origin: string | null, allowedOrigins?: string): Response {
  return new Response(JSON.stringify({ error: message }), {
    status: 429,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Retry-After": String(retryAfter),
      ...corsHeaders(origin, allowedOrigins),
    },
  });
}

function corsHeaders(origin: string | null, allowedOrigins?: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": resolveCorsOrigin(origin, allowedOrigins),
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-Pact-Secret",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function jsonResponse(
  data: unknown,
  status = 200,
  origin: string | null = null,
  allowedOrigins?: string
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...corsHeaders(origin, allowedOrigins),
    },
  });
}

function base64UrlToUint8Array(b64url: string): Uint8Array {
  const padded = b64url.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64url.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function verifyToken(token: string, secret: string): Promise<ChatTokenPayload | null> {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [bodyB64, sigB64] = parts;
    if (!bodyB64 || !sigB64) return null;

    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const sigBytes = base64UrlToUint8Array(sigB64);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes,
      new TextEncoder().encode(bodyB64)
    );
    if (!valid) return null;

    const jsonStr = new TextDecoder().decode(base64UrlToUint8Array(bodyB64));
    const payload = JSON.parse(jsonStr) as ChatTokenPayload;

    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp < nowSec) return null;

    return payload;
  } catch {
    return null;
  }
}

async function authenticateRequest(
  request: Request,
  env: Env,
  expectedRoomCode: string,
  allowQueryToken = false
): Promise<{ payload: ChatTokenPayload } | { error: Response }> {
  const origin = request.headers.get("Origin");
  const url = new URL(request.url);
  const authHeader = request.headers.get("Authorization");
  let token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token && allowQueryToken) {
    token = url.searchParams.get("token")?.trim() ?? "";
  }

  if (!env.CHAT_SECRET) {
    return {
      error: jsonResponse(
        { error: "Сервис чата не настроен." },
        503,
        origin,
        env.ALLOWED_ORIGINS
      ),
    };
  }

  if (!token) {
    return {
      error: jsonResponse(
        { error: "Требуется токен авторизации чата." },
        401,
        origin,
        env.ALLOWED_ORIGINS
      ),
    };
  }

  const payload = await verifyToken(token, env.CHAT_SECRET);
  if (!payload) {
    return {
      error: jsonResponse(
        { error: "Недействительный или истёкший токен." },
        401,
        origin,
        env.ALLOWED_ORIGINS
      ),
    };
  }

  if (payload.playModeCode !== "ONLINE") {
    return {
      error: jsonResponse(
        { error: "Чат и голос доступны только в режиме «Онлайн» (ONLINE)." },
        403,
        origin,
        env.ALLOWED_ORIGINS
      ),
    };
  }

  if (payload.roomCode.toUpperCase() !== expectedRoomCode.toUpperCase()) {
    return {
      error: jsonResponse(
        { error: "Токен не принадлежит этой комнате." },
        403,
        origin,
        env.ALLOWED_ORIGINS
      ),
    };
  }

  return { payload };
}

export class ChatRoomDO extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  private getPeersForChannel(channel: ChatChannel): VoicePeerDTO[] {
    const byPlayer = new Map<string, VoicePeerDTO>();
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as WsAttachment | null;
      if (!att || att.voiceChannel !== channel || !att.sessionId) continue;
      byPlayer.set(att.playerId, {
        playerId: att.playerId,
        nickname: att.nickname,
        avatarColor: att.avatarColor,
        voiceChannel: channel,
        sessionId: att.sessionId,
        trackName: att.trackName,
        muted: att.muted,
        speaking: att.speaking,
      });
    }
    return Array.from(byPlayer.values());
  }

  private broadcastPeers(channel: ChatChannel) {
    const peers = this.getPeersForChannel(channel);
    const payload = JSON.stringify({ type: "voice:peers", channel, peers });
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment() as WsAttachment | null;
      if (att && att.voiceChannel === channel && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(payload);
        } catch {
          // ignore closed socket
        }
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Expected WebSocket", { status: 400 });
      }
      const attJson = request.headers.get("X-Attachment");
      if (!attJson) {
        return new Response("Missing attachment", { status: 400 });
      }
      const attachment = JSON.parse(attJson) as WsAttachment;
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);

      this.ctx.acceptWebSocket(server);
      server.serializeAttachment(attachment);

      if (attachment.voiceChannel) {
        const peers = this.getPeersForChannel(attachment.voiceChannel);
        server.send(
          JSON.stringify({ type: "voice:peers", channel: attachment.voiceChannel, peers })
        );
      }

      return new Response(null, { status: 101, webSocket: client });
    }

    if (url.pathname === "/broadcast" && request.method === "POST") {
      const body = (await request.json()) as {
        channel: ChatChannel;
        message: ChatMessageDTO;
      };
      const frame = JSON.stringify({ type: "chat:message", message: body.message });
      for (const ws of this.ctx.getWebSockets()) {
        const att = ws.deserializeAttachment() as WsAttachment | null;
        if (
          att &&
          att.readableChannels.includes(body.channel) &&
          ws.readyState === WebSocket.OPEN
        ) {
          try {
            ws.send(frame);
          } catch {
            // ignore
          }
        }
      }
      return Response.json({ ok: true });
    }

    if (url.pathname === "/close-all" && request.method === "POST") {
      const closedFrame = JSON.stringify({
        type: "room:closed",
        message: "Хост закрыл комнату. Все данные сессии удалены.",
      });
      for (const ws of this.ctx.getWebSockets()) {
        try {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(closedFrame);
          }
          ws.close(4010, "Room closed");
        } catch {
          // ignore
        }
      }
      return Response.json({ ok: true });
    }

    return new Response("Not found", { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    if (typeof raw !== "string") return;
    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (!att) return;

    try {
      const msg = JSON.parse(raw) as Record<string, unknown>;

      if (msg.type === "auth:refresh" && typeof msg.token === "string") {
        if (!this.env.CHAT_SECRET) {
          ws.close(1011, "Chat secret not configured");
          return;
        }
        const verified = await verifyToken(msg.token, this.env.CHAT_SECRET);
        if (!verified || verified.playModeCode !== "ONLINE" || verified.roomCode !== att.roomCode) {
          ws.close(4003, "Access revoked");
          return;
        }
        const prevVoice = att.voiceChannel;
        const nextVoice = verified.voiceChannel;
        att.readableChannels = verified.readableChannels;
        att.voiceChannel = nextVoice;
        if (prevVoice !== nextVoice) {
          att.sessionId = null;
          att.trackName = null;
          att.muted = false;
          att.speaking = false;
        }
        ws.serializeAttachment(att);

        if (prevVoice && prevVoice !== nextVoice) {
          this.broadcastPeers(prevVoice);
        }
        if (nextVoice) {
          ws.send(
            JSON.stringify({
              type: "voice:peers",
              channel: nextVoice,
              peers: this.getPeersForChannel(nextVoice),
            })
          );
        }
        return;
      }

      if (msg.type === "voice:state") {
        if (!att.voiceChannel) return;
        att.sessionId = typeof msg.sessionId === "string" ? msg.sessionId : att.sessionId;
        att.trackName = typeof msg.trackName === "string" ? msg.trackName : att.trackName;
        if (typeof msg.muted === "boolean") att.muted = msg.muted;
        if (typeof msg.speaking === "boolean") att.speaking = msg.speaking;
        ws.serializeAttachment(att);
        this.broadcastPeers(att.voiceChannel);
        return;
      }

      if (msg.type === "voice:leave") {
        const ch = att.voiceChannel;
        att.sessionId = null;
        att.trackName = null;
        att.muted = false;
        att.speaking = false;
        ws.serializeAttachment(att);
        if (ch) this.broadcastPeers(ch);
      }
    } catch {
      // ignore malformed frames
    }
  }

  async webSocketClose(ws: WebSocket) {
    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (att?.voiceChannel && att.sessionId) {
      att.sessionId = null;
      att.trackName = null;
      ws.serializeAttachment(att);
      this.broadcastPeers(att.voiceChannel);
    }
  }

  async webSocketError(ws: WebSocket) {
    const att = ws.deserializeAttachment() as WsAttachment | null;
    if (att?.voiceChannel && att.sessionId) {
      att.sessionId = null;
      att.trackName = null;
      ws.serializeAttachment(att);
      this.broadcastPeers(att.voiceChannel);
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("Origin");
    const allowedOrigins = env.ALLOWED_ORIGINS;
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(origin, allowedOrigins) });
    }

    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/health" && request.method === "GET") {
      return jsonResponse(
        {
          ok: true,
          service: "pact-chat-worker",
          callsEnabled: isCallsEnabled(env),
        },
        200,
        origin
      );
    }

    // Match /api/rooms/:code/...
    const roomMatch = path.match(/^\/api\/rooms\/([A-Za-z0-9]{4})(\/.*)?$/);
    if (!roomMatch) {
      return jsonResponse({ error: "Not found" }, 404, origin);
    }

    const roomCode = roomMatch[1].toUpperCase();
    const subPath = roomMatch[2] ?? "";

    // 1. Purge webhook (server-to-server)
    if (subPath === "/purge" && request.method === "DELETE") {
      const providedSecret = request.headers.get("X-Pact-Secret") ?? "";
      if (!env.CHAT_SECRET || !timingSafeEqual(providedSecret, env.CHAT_SECRET)) {
        return jsonResponse({ error: "Unauthorized" }, 401, origin);
      }

      const voiceRows = await env.CHAT_DB.prepare(
        "SELECT voice_key FROM chat_messages WHERE room_code = ? AND voice_key IS NOT NULL"
      )
        .bind(roomCode)
        .all<{ voice_key: string }>();

      const keysToDelete = new Set<string>(
        (voiceRows.results ?? []).map((r) => r.voice_key).filter(Boolean)
      );

      const listed = await env.VOICE_BUCKET.list({ prefix: `rooms/${roomCode}/` });
      for (const obj of listed.objects) {
        keysToDelete.add(obj.key);
      }

      if (keysToDelete.size > 0) {
        await env.VOICE_BUCKET.delete(Array.from(keysToDelete));
      }

      await env.CHAT_DB.prepare("DELETE FROM chat_messages WHERE room_code = ?")
        .bind(roomCode)
        .run();

      const stub = env.CHAT_ROOM.getByName(roomCode);
      await stub.fetch("https://do/close-all", { method: "POST" });

      return jsonResponse(
        { ok: true, roomCode, deletedVoiceObjects: keysToDelete.size },
        200,
        origin
      );
    }

    // 2. WebSocket upgrade
    if (subPath === "/ws" && request.method === "GET") {
      const auth = await authenticateRequest(request, env, roomCode, true);
      if ("error" in auth) return auth.error;

      const stub = env.CHAT_ROOM.getByName(roomCode);
      const attachment: WsAttachment = {
        roomCode,
        playerId: auth.payload.playerId,
        nickname: auth.payload.nickname,
        avatarColor: auth.payload.avatarColor,
        readableChannels: auth.payload.readableChannels,
        voiceChannel: auth.payload.voiceChannel,
        sessionId: null,
        trackName: null,
        muted: false,
        speaking: false,
      };

      const doReq = new Request("https://do/ws", {
        headers: {
          Upgrade: request.headers.get("Upgrade") ?? "",
          Connection: request.headers.get("Connection") ?? "",
          "X-Attachment": JSON.stringify(attachment),
        },
      });
      return stub.fetch(doReq);
    }

    // 3. Get message history
    if (subPath === "/messages" && request.method === "GET") {
      const auth = await authenticateRequest(request, env, roomCode);
      if ("error" in auth) return auth.error;

      const channel = (url.searchParams.get("channel") ?? "GENERAL").toUpperCase() as ChatChannel;
      if (!VALID_CHANNELS.has(channel)) {
        return jsonResponse({ error: "Неизвестный канал." }, 400, origin);
      }
      if (!auth.payload.readableChannels.includes(channel)) {
        return jsonResponse({ error: "Нет доступа к чтению этого канала." }, 403, origin);
      }

      const limit = parseMessagesLimit(url.searchParams.get("limit"));
      const nowSec = Math.floor(Date.now() / 1000);
      const rows = await env.CHAT_DB.prepare(
        `SELECT id, room_code, channel, player_id, nickname, avatar_color, kind,
                text_content, voice_key, voice_mime, voice_duration_ms, created_at
         FROM chat_messages
         WHERE room_code = ? AND channel = ? AND expires_at > ?
         ORDER BY created_at ASC
         LIMIT ?`
      )
        .bind(roomCode, channel, nowSec, limit)
        .all<{
          id: string;
          room_code: string;
          channel: ChatChannel;
          player_id: string;
          nickname: string;
          avatar_color: string;
          kind: "TEXT" | "VOICE";
          text_content: string | null;
          voice_key: string | null;
          voice_mime: string | null;
          voice_duration_ms: number | null;
          created_at: number;
        }>();

      const messages: ChatMessageDTO[] = (rows.results ?? []).map((r) => ({
        id: r.id,
        roomCode: r.room_code,
        channel: r.channel,
        playerId: r.player_id,
        nickname: r.nickname,
        avatarColor: r.avatar_color,
        kind: r.kind,
        textContent: r.text_content,
        voiceUrl: r.kind === "VOICE" ? `/api/rooms/${roomCode}/voice/${r.id}` : null,
        voiceMime: r.voice_mime,
        voiceDurationMs: r.voice_duration_ms,
        createdAt: r.created_at,
      }));

      return jsonResponse({ messages }, 200, origin);
    }

    // 4. Send text message
    if (subPath === "/messages" && request.method === "POST") {
      const auth = await authenticateRequest(request, env, roomCode);
      if ("error" in auth) return auth.error;

      const msgRl = checkWorkerRateLimit(`msg:${roomCode}:${auth.payload.playerId}`, MSG_RATE_LIMIT_MAX);
      if (!msgRl.allowed) {
        return rateLimitResponse("Слишком много сообщений. Подождите немного.", msgRl.retryAfter, origin, allowedOrigins);
      }

      const body = (await request.json().catch(() => ({}))) as {
        channel?: string;
        text?: string;
      };
      const channel = (body.channel ?? "GENERAL").toUpperCase() as ChatChannel;
      if (!VALID_CHANNELS.has(channel)) {
        return jsonResponse({ error: "Неизвестный канал." }, 400, origin);
      }
      if (!auth.payload.writableChannels.includes(channel)) {
        return jsonResponse({ error: "Отправка сообщений в этот канал сейчас заблокирована." }, 403, origin);
      }

      const text = (body.text ?? "").trim();
      if (text.length < 1 || text.length > MAX_TEXT_LENGTH) {
        return jsonResponse({ error: "Сообщение должно быть от 1 до 500 символов." }, 400, origin);
      }

      const id = crypto.randomUUID();
      const nowSec = Math.floor(Date.now() / 1000);
      const expiresAt = nowSec + TTL_SECONDS;

      await env.CHAT_DB.prepare(
        `INSERT INTO chat_messages
         (id, room_code, channel, player_id, nickname, avatar_color, kind, text_content, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, 'TEXT', ?, ?, ?)`
      )
        .bind(
          id,
          roomCode,
          channel,
          auth.payload.playerId,
          auth.payload.nickname,
          auth.payload.avatarColor,
          text,
          nowSec,
          expiresAt
        )
        .run();

      const message: ChatMessageDTO = {
        id,
        roomCode,
        channel,
        playerId: auth.payload.playerId,
        nickname: auth.payload.nickname,
        avatarColor: auth.payload.avatarColor,
        kind: "TEXT",
        textContent: text,
        voiceUrl: null,
        voiceMime: null,
        voiceDurationMs: null,
        createdAt: nowSec,
      };

      const stub = env.CHAT_ROOM.getByName(roomCode);
      await stub.fetch("https://do/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, message }),
      });

      return jsonResponse({ message }, 201, origin);
    }

    // 5. Upload voice note (ГС)
    if (subPath === "/voice" && request.method === "POST") {
      const auth = await authenticateRequest(request, env, roomCode);
      if ("error" in auth) return auth.error;

      const voiceRl = checkWorkerRateLimit(`voice:${roomCode}:${auth.payload.playerId}`, VOICE_RATE_LIMIT_MAX);
      if (!voiceRl.allowed) {
        return rateLimitResponse("Слишком много голосовых сообщений. Подождите немного.", voiceRl.retryAfter, origin, allowedOrigins);
      }

      let form: FormData;
      try {
        form = await request.formData();
      } catch {
        return jsonResponse({ error: "Некорректный multipart-запрос." }, 400, origin, allowedOrigins);
      }

      const channel = String(form.get("channel") ?? "GENERAL").toUpperCase() as ChatChannel;
      if (!VALID_CHANNELS.has(channel)) {
        return jsonResponse({ error: "Неизвестный канал." }, 400, origin, allowedOrigins);
      }
      if (!auth.payload.writableChannels.includes(channel)) {
        return jsonResponse(
          { error: "Отправка ГС в этот канал сейчас заблокирована." },
          403,
          origin,
          allowedOrigins
        );
      }

      const audio = form.get("audio");
      if (!(audio instanceof File)) {
        return jsonResponse({ error: "Аудиофайл не найден." }, 400, origin, allowedOrigins);
      }
      if (audio.size === 0 || audio.size > MAX_VOICE_BYTES) {
        return jsonResponse(
          { error: "Размер голосового сообщения должен быть до 2 МБ." },
          400,
          origin,
          allowedOrigins
        );
      }

      const baseMime = normalizeAllowedVoiceMime(audio.type || "audio/webm");
      if (!baseMime) {
        return jsonResponse(
          { error: "Неподдерживаемый формат аудио." },
          400,
          origin,
          allowedOrigins
        );
      }

      const durationMs = Math.min(
        MAX_VOICE_DURATION_MS,
        Math.max(500, Number(form.get("durationMs") ?? "1000") || 1000)
      );

      const ext = voiceExtensionForMime(baseMime);
      const id = crypto.randomUUID();
      const voiceKey = `rooms/${roomCode}/${id}.${ext}`;
      const nowSec = Math.floor(Date.now() / 1000);
      const expiresAt = nowSec + TTL_SECONDS;

      const usedRow = await env.CHAT_DB.prepare(
        "SELECT COALESCE(SUM(voice_size_bytes), 0) AS used_bytes FROM chat_messages WHERE kind = 'VOICE' AND expires_at > ?"
      )
        .bind(nowSec)
        .first<{ used_bytes: number }>();

      if (Number(usedRow?.used_bytes ?? 0) + audio.size > MAX_VOICE_BUCKET_BYTES) {
        return jsonResponse(
          { error: "Превышен лимит хранилища голосовых сообщений (500 МБ)." },
          507,
          origin,
          allowedOrigins
        );
      }

      await env.VOICE_BUCKET.put(voiceKey, await audio.arrayBuffer(), {
        httpMetadata: { contentType: baseMime },
      });

      await env.CHAT_DB.prepare(
        `INSERT INTO chat_messages
         (id, room_code, channel, player_id, nickname, avatar_color, kind, voice_key, voice_mime, voice_duration_ms, voice_size_bytes, created_at, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, 'VOICE', ?, ?, ?, ?, ?, ?)`
      )
        .bind(
          id,
          roomCode,
          channel,
          auth.payload.playerId,
          auth.payload.nickname,
          auth.payload.avatarColor,
          voiceKey,
          baseMime,
          durationMs,
          audio.size,
          nowSec,
          expiresAt
        )
        .run();

      const message: ChatMessageDTO = {
        id,
        roomCode,
        channel,
        playerId: auth.payload.playerId,
        nickname: auth.payload.nickname,
        avatarColor: auth.payload.avatarColor,
        kind: "VOICE",
        textContent: null,
        voiceUrl: `/api/rooms/${roomCode}/voice/${id}`,
        voiceMime: baseMime,
        voiceDurationMs: durationMs,
        createdAt: nowSec,
      };

      const stub = env.CHAT_ROOM.getByName(roomCode);
      await stub.fetch("https://do/broadcast", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ channel, message }),
      });

      return jsonResponse({ message }, 201, origin, allowedOrigins);
    }

    // 6. Stream voice note from R2
    const voiceGetMatch = subPath.match(/^\/voice\/([A-Za-z0-9-]+)$/);
    if (voiceGetMatch && request.method === "GET") {
      const auth = await authenticateRequest(request, env, roomCode, true);
      if ("error" in auth) return auth.error;

      const msgId = voiceGetMatch[1];
      const row = await env.CHAT_DB.prepare(
        "SELECT channel, voice_key, voice_mime FROM chat_messages WHERE id = ? AND room_code = ?"
      )
        .bind(msgId, roomCode)
        .first<{ channel: ChatChannel; voice_key: string | null; voice_mime: string | null }>();

      if (!row || !row.voice_key) {
        return jsonResponse({ error: "Голосовое сообщение не найдено." }, 404, origin, allowedOrigins);
      }
      if (!auth.payload.readableChannels.includes(row.channel)) {
        return jsonResponse(
          { error: "Нет доступа к этому голосовому сообщению." },
          403,
          origin,
          allowedOrigins
        );
      }

      const obj = await env.VOICE_BUCKET.get(row.voice_key);
      if (!obj) {
        return jsonResponse(
          { error: "Аудиофайл удалён по сроку хранения." },
          404,
          origin,
          allowedOrigins
        );
      }

      const safeMime = normalizeAllowedVoiceMime(row.voice_mime) ?? "audio/webm";
      return new Response(obj.body, {
        status: 200,
        headers: {
          "Content-Type": safeMime,
          "Content-Disposition": "inline",
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, max-age=3600",
          ...corsHeaders(origin, allowedOrigins),
        },
      });
    }

    // 7. Cloudflare Calls SFU proxy
    if (subPath.startsWith("/calls/")) {
      const auth = await authenticateRequest(request, env, roomCode);
      if ("error" in auth) return auth.error;

      if (!auth.payload.voiceChannel) {
        return jsonResponse({ error: "Голосовой канал сейчас заблокирован для вас." }, 403, origin, allowedOrigins);
      }
      if (!isCallsEnabled(env)) {
        return jsonResponse(
          { error: "Голосовые звонки отключены (CALLS_ENABLED=false)." },
          503,
          origin,
          allowedOrigins
        );
      }

      const callsRl = checkWorkerRateLimit(`calls:${roomCode}:${auth.payload.playerId}`, CALLS_RATE_LIMIT_MAX);
      if (!callsRl.allowed) {
        return rateLimitResponse("Слишком много запросов к голосовому серверу.", callsRl.retryAfter, origin, allowedOrigins);
      }

      const callsSubPath = subPath.slice("/calls".length);
      const allowedCallsPath =
        callsSubPath === "/sessions/new" ||
        /^\/sessions\/[A-Za-z0-9_-]+\/(tracks\/new|renegotiate|tracks\/close)$/.test(callsSubPath);

      if (!allowedCallsPath) {
        return jsonResponse({ error: "Неизвестный endpoint Calls." }, 404, origin, allowedOrigins);
      }

      if (callsSubPath === "/sessions/new" && !allowRoomCallsSession(roomCode)) {
        return rateLimitResponse(
          `Достигнут лимит голосовых сессий для комнаты (${MAX_CALLS_SESSIONS_PER_ROOM}/ч).`,
          60,
          origin,
          allowedOrigins
        );
      }

      const upstreamUrl = `https://rtc.live.cloudflare.com/v1/apps/${env.CALLS_APP_ID}${callsSubPath}`;
      const bodyText = request.method === "GET" ? undefined : await request.text();
      const shouldSendBody =
        Boolean(bodyText && bodyText.trim().length > 0) &&
        !(callsSubPath === "/sessions/new" && bodyText?.trim() === "{}");

      const upstreamRes = await fetch(upstreamUrl, {
        method: request.method,
        headers: {
          Authorization: `Bearer ${env.CALLS_APP_SECRET}`,
          ...(shouldSendBody ? { "Content-Type": "application/json" } : {}),
        },
        ...(shouldSendBody ? { body: bodyText } : {}),
      });

      const resText = await upstreamRes.text();
      return new Response(resText, {
        status: upstreamRes.status,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          ...corsHeaders(origin, allowedOrigins),
        },
      });
    }

    return jsonResponse({ error: "Not found" }, 404, origin);
  },

  async scheduled(_controller: ScheduledController, env: Env, _ctx: ExecutionContext): Promise<void> {
    const nowSec = Math.floor(Date.now() / 1000);
    const expiredCheck = await env.CHAT_DB.prepare(
      "SELECT COUNT(*) AS cnt FROM chat_messages WHERE expires_at < ?"
    )
      .bind(nowSec)
      .first<{ cnt: number }>();

    if (Number(expiredCheck?.cnt ?? 0) === 0) {
      return;
    }

    const expiredVoice = await env.CHAT_DB.prepare(
      "SELECT voice_key FROM chat_messages WHERE expires_at < ? AND voice_key IS NOT NULL LIMIT 500"
    )
      .bind(nowSec)
      .all<{ voice_key: string }>();

    const keys = (expiredVoice.results ?? []).map((r) => r.voice_key).filter(Boolean);
    if (keys.length > 0) {
      await env.VOICE_BUCKET.delete(keys);
    }

    await env.CHAT_DB.prepare("DELETE FROM chat_messages WHERE expires_at < ?").bind(nowSec).run();
  },
};
