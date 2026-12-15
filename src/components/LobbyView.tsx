"use client";

import React, { useEffect, useState } from "react";
import QRCode from "qrcode";
import {
  Copy,
  Check,
  Play,
  ShieldAlert,
  Moon,
  Crown,
  Sliders,
  Trash2,
  Users,
} from "lucide-react";
import type { GameTypeCode, RoomStatePayload } from "@/lib/types";

interface LobbyViewProps {
  state: RoomStatePayload;
  onUpdateSettings: (payload: Record<string, unknown>) => Promise<void>;
  onStartGame: () => Promise<void>;
  onCloseRoom: () => Promise<void>;
}

const MIN_PLAYERS: Record<GameTypeCode, number> = {
  BUNKER: 4,
  MAFIA: 5,
  EMPIRE: 3,
};

const MAFIA_ROLE_LABELS: Record<string, string> = {
  MAFIA: "Мафия",
  DON: "Дон мафии",
  COMMISSIONER: "Комиссар",
  DOCTOR: "Доктор",
  MANIAC: "Маньяк",
};

export function LobbyView({
  state,
  onUpdateSettings,
  onStartGame,
  onCloseRoom,
}: LobbyViewProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);

  const isHost = state.me.isHost;
  const minPlayers = MIN_PLAYERS[state.room.gameTypeCode];
  const canStart = state.players.length >= minPlayers;

  useEffect(() => {
    const url = `${window.location.origin}/room/${state.room.code}`;
    QRCode.toDataURL(url, {
      width: 220,
      margin: 1,
      color: { dark: "#14161B", light: "#FFFFFF" },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(null));
  }, [state.room.code]);

  const copyInvite = async () => {
    const url = `${window.location.origin}/room/${state.room.code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleStart = async () => {
    setStarting(true);
    try {
      await onStartGame();
    } finally {
      setStarting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Room Code & QR Invite */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
        <div className="md:col-span-7 pact-surface rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div>
            <span className="text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
              Код комнаты для входа с телефона
            </span>
            <div className="font-display text-4xl sm:text-5xl font-extrabold tracking-[0.2em] mt-1">
              {state.room.code}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={copyInvite}
              className="pact-btn-primary px-4 py-3 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              <span>{copied ? "Ссылка скопирована" : "Скопировать ссылку"}</span>
            </button>

            {isHost && (
              <button
                type="button"
                onClick={onCloseRoom}
                className="pact-well px-4 py-3 rounded-2xl text-sm font-semibold inline-flex items-center gap-2 text-rose-400 hover:opacity-85 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Закрыть комнату</span>
              </button>
            )}
          </div>
        </div>

        <div className="md:col-span-5 pact-surface rounded-3xl p-5 flex items-center justify-center gap-4">
          {qrDataUrl ? (
            <div className="bg-white p-2.5 rounded-2xl shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={qrDataUrl}
                alt={`QR-код для входа в комнату ${state.room.code}`}
                className="w-28 h-28 sm:w-32 sm:h-32"
              />
            </div>
          ) : null}
          <div className="text-sm space-y-1">
            <div className="font-bold">Быстрый вход</div>
            <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
              Наведите камеру телефона на QR-код или введите код <strong>{state.room.code}</strong> на главной.
            </p>
          </div>
        </div>
      </div>

      {/* Players Roster */}
      <section className="pact-surface rounded-3xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5" style={{ color: "var(--accent)" }} />
            <h2 className="font-display text-base sm:text-lg font-bold">
              Игроки ({state.players.length})
            </h2>
          </div>
          {!canStart && (
            <span className="text-xs font-semibold text-amber-400">
              Нужно минимум {minPlayers} чел.
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
          {state.players.map((p) => (
            <div
              key={p.id}
              className="pact-well rounded-2xl p-3 flex items-center gap-2.5"
            >
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center font-display font-bold text-sm text-white shrink-0"
                style={{ backgroundColor: p.avatarColor }}
              >
                {p.nickname.slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold truncate">
                  {p.nickname}
                  {p.id === state.me.id ? " (Вы)" : ""}
                </div>
                <div className="flex items-center gap-1.5 text-[11px]" style={{ color: "var(--text-muted)" }}>
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      p.isConnected ? "bg-emerald-400" : "bg-slate-500"
                    }`}
                  />
                  <span>{p.isHost ? "Хост" : p.isConnected ? "В сети" : "Офлайн"}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Host Settings */}
      <section className="pact-surface rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Sliders className="w-5 h-5" style={{ color: "var(--accent)" }} />
          <h2 className="font-display text-base sm:text-lg font-bold">
            {isHost ? "Настройки партии" : "Выбранный режим"}
          </h2>
        </div>

        {/* Game Selector */}
        <div className="grid grid-cols-3 gap-2.5">
          {(
            [
              { code: "BUNKER", label: "Бункер", icon: <ShieldAlert className="w-5 h-5" /> },
              { code: "MAFIA", label: "Мафия", icon: <Moon className="w-5 h-5" /> },
              { code: "EMPIRE", label: "Империя", icon: <Crown className="w-5 h-5" /> },
            ] as const
          ).map((g) => {
            const active = state.room.gameTypeCode === g.code;
            return (
              <button
                key={g.code}
                type="button"
                disabled={!isHost}
                onClick={() => onUpdateSettings({ gameTypeCode: g.code })}
                className={`p-3.5 rounded-2xl border flex flex-col items-center gap-1.5 text-sm font-bold transition ${
                  active ? "pact-btn-primary border-transparent" : "pact-well"
                } ${isHost ? "cursor-pointer" : "opacity-80 cursor-default"}`}
              >
                {g.icon}
                <span>{g.label}</span>
              </button>
            );
          })}
        </div>

        {/* Timer Config */}
        <div className="flex flex-wrap items-center justify-between gap-3 pact-well rounded-2xl p-4">
          <div>
            <div className="text-sm font-bold">Таймер раунда / обсуждения</div>
            <div className="text-xs" style={{ color: "var(--text-muted)" }}>
              Время на выступление или запоминание списка
            </div>
          </div>
          <div className="flex items-center gap-2">
            {[30, 45, 60, 90].map((sec) => (
              <button
                key={sec}
                type="button"
                disabled={!isHost}
                onClick={() => onUpdateSettings({ roundTimerSec: sec })}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                  state.room.roundTimerSec === sec ? "pact-btn-primary" : "pact-surface"
                } ${isHost ? "cursor-pointer" : "cursor-default"}`}
              >
                {sec}с
              </button>
            ))}
          </div>
        </div>

        {/* Mafia Role Config */}
        {state.room.gameTypeCode === "MAFIA" && (
          <div className="pact-well rounded-2xl p-4 space-y-3">
            <div className="text-sm font-bold">Состав ролей в Мафии</div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {Object.entries(MAFIA_ROLE_LABELS).map(([roleCode, label]) => {
                const count = state.mafiaConfig[roleCode] ?? 0;
                return (
                  <div
                    key={roleCode}
                    className="pact-surface rounded-xl p-3 flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-semibold">{label}</span>
                    <div className="flex items-center gap-1.5">
                      {isHost && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              mafiaConfig: {
                                ...state.mafiaConfig,
                                [roleCode]: Math.max(0, count - 1),
                              },
                            })
                          }
                          className="pact-well w-6 h-6 rounded-lg text-xs font-bold cursor-pointer"
                        >
                          -
                        </button>
                      )}
                      <span className="text-sm font-display font-bold w-4 text-center">
                        {count}
                      </span>
                      {isHost && (
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateSettings({
                              mafiaConfig: {
                                ...state.mafiaConfig,
                                [roleCode]: Math.min(4, count + 1),
                              },
                            })
                          }
                          className="pact-well w-6 h-6 rounded-lg text-xs font-bold cursor-pointer"
                        >
                          +
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Empire Theme Config */}
        {state.room.gameTypeCode === "EMPIRE" && isHost && (
          <div className="pact-well rounded-2xl p-4 space-y-3">
            <div className="text-sm font-bold">Тема для загадывания</div>
            <select
              value={state.empireThemeId ?? ""}
              onChange={(e) =>
                onUpdateSettings({
                  empireThemeId: e.target.value ? Number(e.target.value) : null,
                  empireCustomTheme: null,
                })
              }
              className="pact-surface w-full px-3.5 py-2.5 rounded-xl text-sm font-medium focus:outline-none"
            >
              {state.empireThemes.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title}
                </option>
              ))}
            </select>
            <input
              type="text"
              placeholder="Или введите свою тему (необязательно)"
              value={state.empireCustomTheme ?? ""}
              onChange={(e) =>
                onUpdateSettings({
                  empireCustomTheme: e.target.value || null,
                })
              }
              className="pact-surface w-full px-3.5 py-2.5 rounded-xl text-sm focus:outline-none"
            />
          </div>
        )}

        {isHost ? (
          <button
            type="button"
            disabled={!canStart || starting}
            onClick={handleStart}
            className="pact-btn-primary w-full py-4 rounded-2xl font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-5 h-5" />
            <span>
              {starting
                ? "Раздаём карты..."
                : canStart
                  ? "Начать игру"
                  : `Ждём игроков (${state.players.length}/${minPlayers})`}
            </span>
          </button>
        ) : (
          <div className="pact-well rounded-2xl p-4 text-center text-sm font-medium animate-pact-pulse">
            Ожидаем, пока хост запустит игру...
          </div>
        )}
      </section>
    </div>
  );
}
