"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatChannel } from "@/lib/chatRules";
import type { RoomChatConfig } from "@/lib/types";

export interface ChatMessageItem {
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

export interface VoicePeerItem {
  playerId: string;
  nickname: string;
  avatarColor: string;
  voiceChannel: ChatChannel;
  sessionId: string | null;
  trackName: string | null;
  muted: boolean;
  speaking: boolean;
}

export function useOnlineChat(
  roomCode: string,
  chatConfig: RoomChatConfig | null,
  isPanelOpen: boolean,
  onRoomClosed?: (message: string) => void
) {
  const [messagesByChannel, setMessagesByChannel] = useState<
    Record<ChatChannel, ChatMessageItem[]>
  >({
    GENERAL: [],
    MAFIA: [],
    DEAD: [],
  });
  const [voicePeers, setVoicePeers] = useState<VoicePeerItem[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [chatError, setChatError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const panelOpenRef = useRef(isPanelOpen);
  const configRef = useRef(chatConfig);
  const onRoomClosedRef = useRef(onRoomClosed);

  useEffect(() => {
    onRoomClosedRef.current = onRoomClosed;
  }, [onRoomClosed]);

  useEffect(() => {
    panelOpenRef.current = isPanelOpen;
    if (isPanelOpen) {
      setUnreadCount(0);
    }
  }, [isPanelOpen]);

  useEffect(() => {
    configRef.current = chatConfig;
  }, [chatConfig]);

  const appendMessage = useCallback((msg: ChatMessageItem) => {
    setMessagesByChannel((prev) => {
      const existing = prev[msg.channel] ?? [];
      if (existing.some((m) => m.id === msg.id)) return prev;
      return {
        ...prev,
        [msg.channel]: [...existing, msg].slice(-120),
      };
    });
  }, []);

  // Fetch message history for readable channels
  useEffect(() => {
    if (!chatConfig) {
      setMessagesByChannel({ GENERAL: [], MAFIA: [], DEAD: [] });
      setVoicePeers([]);
      setUnreadCount(0);
      return;
    }

    let cancelled = false;
    const loadHistory = async () => {
      await Promise.all(
        chatConfig.readableChannels.map(async (channel) => {
          try {
            const res = await fetch(
              `${chatConfig.workerUrl}/api/rooms/${roomCode}/messages?channel=${channel}&limit=80`,
              {
                headers: {
                  Authorization: `Bearer ${chatConfig.token}`,
                },
              }
            );
            if (!res.ok || cancelled) return;
            const data = (await res.json()) as { messages?: ChatMessageItem[] };
            if (!cancelled && Array.isArray(data.messages)) {
              setMessagesByChannel((prev) => ({
                ...prev,
                [channel]: data.messages ?? [],
              }));
            }
          } catch {
            // ignore transient network errors
          }
        })
      );
    };

    void loadHistory();
    return () => {
      cancelled = true;
    };
  }, [roomCode, chatConfig?.workerUrl, chatConfig?.readableChannels.join(",")]);

  // Connect & maintain WebSocket to ChatRoomDO
  useEffect(() => {
    if (!chatConfig) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pingTimer: ReturnType<typeof setInterval> | null = null;

    const connect = () => {
      if (closed || !configRef.current) return;
      const cfg = configRef.current;
      const wsBase = cfg.workerUrl.replace(/^http/, "ws");
      const ws = new WebSocket(
        `${wsBase}/api/rooms/${roomCode}/ws?token=${encodeURIComponent(cfg.token)}`
      );
      wsRef.current = ws;

      ws.onopen = () => {
        setWsConnected(true);
        setChatError(null);
        if (pingTimer) clearInterval(pingTimer);
        pingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send("ping");
          }
        }, 25_000);
      };

      ws.onmessage = (event) => {
        if (typeof event.data !== "string" || event.data === "pong") return;
        try {
          const data = JSON.parse(event.data) as {
            type?: string;
            message?: ChatMessageItem | string;
            peers?: VoicePeerItem[];
          };
          if (data.type === "room:closed") {
            closed = true;
            const text =
              typeof data.message === "string" && data.message.trim()
                ? data.message
                : "Хост закрыл комнату. Все данные сессии удалены.";
            onRoomClosedRef.current?.(text);
            ws.close();
          } else if (data.type === "chat:message" && data.message && typeof data.message === "object") {
            appendMessage(data.message);
            if (!panelOpenRef.current) {
              setUnreadCount((c) => c + 1);
            }
          } else if (data.type === "voice:peers" && Array.isArray(data.peers)) {
            setVoicePeers(data.peers);
          }
        } catch {
          // ignore malformed WS frames
        }
      };

      ws.onclose = (event) => {
        setWsConnected(false);
        if (pingTimer) {
          clearInterval(pingTimer);
          pingTimer = null;
        }
        if (event.code === 4010) {
          closed = true;
          onRoomClosedRef.current?.("Хост закрыл комнату. Все данные сессии удалены.");
          return;
        }
        if (!closed) {
          reconnectTimer = setTimeout(connect, 2000);
        }
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pingTimer) clearInterval(pingTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [roomCode, Boolean(chatConfig), chatConfig?.workerUrl, appendMessage]);

  // Push updated permissions token over existing WS on phase/role changes
  useEffect(() => {
    if (!chatConfig || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
      return;
    }
    wsRef.current.send(
      JSON.stringify({
        type: "auth:refresh",
        token: chatConfig.token,
      })
    );
  }, [chatConfig?.token]);

  const sendText = useCallback(
    async (channel: ChatChannel, text: string): Promise<boolean> => {
      if (!chatConfig) return false;
      const trimmed = text.trim();
      if (!trimmed) return false;

      try {
        const res = await fetch(`${chatConfig.workerUrl}/api/rooms/${roomCode}/messages`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${chatConfig.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ channel, text: trimmed }),
        });
        const data = (await res.json()) as { message?: ChatMessageItem; error?: string };
        if (!res.ok) {
          setChatError(data.error ?? "Не удалось отправить сообщение.");
          return false;
        }
        if (data.message) {
          appendMessage(data.message);
        }
        setChatError(null);
        return true;
      } catch {
        setChatError("Ошибка сети при отправке сообщения.");
        return false;
      }
    },
    [roomCode, chatConfig, appendMessage]
  );

  const sendVoiceNote = useCallback(
    async (channel: ChatChannel, blob: Blob, durationMs: number): Promise<boolean> => {
      if (!chatConfig) return false;
      try {
        const form = new FormData();
        form.append("channel", channel);
        form.append("durationMs", String(Math.round(durationMs)));
        form.append("audio", blob, "voice-note.webm");

        const res = await fetch(`${chatConfig.workerUrl}/api/rooms/${roomCode}/voice`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${chatConfig.token}`,
          },
          body: form,
        });
        const data = (await res.json()) as { message?: ChatMessageItem; error?: string };
        if (!res.ok) {
          setChatError(data.error ?? "Не удалось отправить голосовое сообщение.");
          return false;
        }
        if (data.message) {
          appendMessage(data.message);
        }
        setChatError(null);
        return true;
      } catch {
        setChatError("Ошибка сети при загрузке ГС.");
        return false;
      }
    },
    [roomCode, chatConfig, appendMessage]
  );

  const sendVoiceWsState = useCallback(
    (payload: {
      type: "voice:state" | "voice:leave";
      sessionId?: string | null;
      trackName?: string | null;
      muted?: boolean;
      speaking?: boolean;
    }) => {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify(payload));
      }
    },
    []
  );

  return {
    messagesByChannel,
    voicePeers,
    wsConnected,
    unreadCount,
    chatError,
    setChatError,
    sendText,
    sendVoiceNote,
    sendVoiceWsState,
  };
}
