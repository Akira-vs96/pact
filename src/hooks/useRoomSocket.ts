"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, Socket } from "socket.io-client";
import type { RoomStatePayload } from "@/lib/types";

export function saveRoomSession(code: string, sessionToken: string) {
  const key = `pact_session_${code.toUpperCase()}`;
  localStorage.setItem(key, sessionToken);
  document.cookie = `${key}=${sessionToken}; path=/; max-age=86400; SameSite=Lax`;
}

export function loadRoomSession(code: string): string | null {
  const key = `pact_session_${code.toUpperCase()}`;
  const fromLs = localStorage.getItem(key);
  if (fromLs) return fromLs;

  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${key}=`));
  return match ? match.split("=")[1] : null;
}

export function clearRoomSession(code: string) {
  const key = `pact_session_${code.toUpperCase()}`;
  localStorage.removeItem(key);
  document.cookie = `${key}=; path=/; max-age=0`;
}

export function getOrCreateClientId(): string {
  if (typeof window === "undefined") return "";
  const key = "pact_client_id";
  let id = localStorage.getItem(key);
  if (!id) {
    id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `c_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(key, id);
  }
  return id;
}

export function useRoomSocket(code: string) {
  const [state, setState] = useState<RoomStatePayload | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [closedMessage, setClosedMessage] = useState<string | null>(null);
  const [kickedMessage, setKickedMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ id: number; text: string } | null>(null);
  const [needsJoin, setNeedsJoin] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  const markRoomClosed = useCallback(
    (message?: string) => {
      clearRoomSession(code);
      setState(null);
      setNeedsJoin(false);
      setError(null);
      setClosedMessage(message ?? "Комната закрыта.");
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setIsConnected(false);
    },
    [code]
  );

  const markKicked = useCallback(
    (message?: string) => {
      const msg = message ?? "Вы были исключены хостом.";
      clearRoomSession(code);
      if (typeof window !== "undefined") {
        sessionStorage.setItem("pact_kicked_notice", msg);
      }
      setState(null);
      setNeedsJoin(false);
      setError(null);
      setKickedMessage(msg);
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setIsConnected(false);
    },
    [code]
  );

  const connectWithToken = useCallback(
    (token: string) => {
      if (socketRef.current) {
        socketRef.current.disconnect();
      }

      const socket = io({
        path: "/socket.io",
        reconnection: true,
        reconnectionAttempts: Infinity,
        reconnectionDelay: 800,
        reconnectionDelayMax: 4000,
      });
      socketRef.current = socket;

      const doRejoin = () => {
        socket.emit(
          "room:rejoin",
          {
            code: code.toUpperCase(),
            sessionToken: token,
            clientId: getOrCreateClientId(),
          },
          (res: { ok: boolean; error?: string; roomClosed?: boolean; kicked?: boolean }) => {
            if (res?.kicked) {
              markKicked(res.error ?? "Вы были исключены хостом.");
            } else if (res?.roomClosed) {
              markRoomClosed(res.error ?? "Хост закрыл комнату. Все данные сессии удалены.");
            } else if (!res?.ok) {
              setState(null);
              setNeedsJoin(true);
              setError(res?.error ?? "Не удалось войти в комнату.");
            } else {
              setNeedsJoin(false);
              setError(null);
            }
          }
        );
      };

      socket.on("connect", () => {
        setIsConnected(true);
        doRejoin();
      });

      socket.on("disconnect", () => {
        setIsConnected(false);
      });

      socket.on("room:state", (payload: RoomStatePayload) => {
        setState(payload);
        setNeedsJoin(false);
        setError(null);
      });

      socket.on("room:closed", (data: { message?: string }) => {
        markRoomClosed(data?.message ?? "Комната закрыта.");
      });

      socket.on("room:kicked", (data: { message?: string }) => {
        markKicked(data?.message ?? "Вы были исключены хостом.");
      });

      socket.on("room:notice", (data: { message?: string }) => {
        if (data?.message) {
          setNotice({ id: Date.now() + Math.random(), text: data.message });
        }
      });
    },
    [code, markRoomClosed, markKicked]
  );

  useEffect(() => {
    const token = loadRoomSession(code);
    if (!token) {
      setNeedsJoin(true);
      return;
    }

    connectWithToken(token);

    const handleVisibility = () => {
      if (document.visibilityState === "visible" && socketRef.current && !socketRef.current.connected) {
        socketRef.current.connect();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      socketRef.current?.disconnect();
      socketRef.current = null;
    };
  }, [code, connectWithToken]);

  const emitWithAck = useCallback(
    <T = { ok: boolean; error?: string; note?: string }>(
      event: string,
      payload?: unknown
    ): Promise<T> => {
      return new Promise((resolve) => {
        if (!socketRef.current) {
          resolve({ ok: false, error: "Нет соединения с сервером." } as T);
          return;
        }
        if (payload !== undefined) {
          socketRef.current.emit(event, payload, (res: T) => resolve(res));
        } else {
          socketRef.current.emit(event, (res: T) => resolve(res));
        }
      });
    },
    []
  );

  return {
    state,
    isConnected,
    error,
    setError,
    closedMessage,
    kickedMessage,
    notice,
    needsJoin,
    markRoomClosed,
    connectWithToken,
    emitWithAck,
  };
}
