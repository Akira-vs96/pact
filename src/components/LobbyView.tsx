"use client";

import React, { useEffect, useRef, useState } from "react";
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
  Globe,
  Armchair,
  Smartphone,
  Flame,
  Plus,
  X,
  Bot,
  Timer,
  UserX,
} from "lucide-react";
import type { GameTypeCode, PlayModeCode, RoomStatePayload } from "@/lib/types";
import { getMafiaRoleImage } from "@/lib/mafiaRoleArt";

interface LobbyViewProps {
  state: RoomStatePayload;
  onUpdateSettings: (payload: Record<string, unknown>) => Promise<void>;
  onAddLocalPlayer: (nickname: string) => Promise<void>;
  onRemoveLocalPlayer: (playerId: string) => Promise<void>;
  onKickPlayer: (playerId: string) => Promise<void>;
  onStartGame: () => Promise<void>;
  onCloseRoom: () => Promise<void>;
}

const MIN_PLAYERS: Record<GameTypeCode, number> = {
  BUNKER: 4,
  MAFIA: 5,
  EMPIRE: 3,
};

function formatPlayersCount(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} игрок`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} игрока`;
  return `${n} игроков`;
}

const PLAY_MODES: {
  code: PlayModeCode;
  title: string;
  desc: string;
  icon: React.ReactNode;
}[] = [
  {
    code: "ONLINE",
    title: "Онлайн",
    desc: "Созвон в Discord / Zoom, у каждого свой экран.",
    icon: <Globe className="w-5 h-5" />,
  },
  {
    code: "IN_PERSON",
    title: "За одним столом",
    desc: "Живая встреча: шторка приватности + ТВ-экран.",
    icon: <Armchair className="w-5 h-5" />,
  },
  {
    code: "PASS_AND_PLAY",
    title: "Один телефон на всех",
    desc: "Pass & Play: передаём устройство по кругу с защитной заглушкой.",
    icon: <Smartphone className="w-5 h-5" />,
  },
];

export function LobbyView({
  state,
  onUpdateSettings,
  onAddLocalPlayer,
  onRemoveLocalPlayer,
  onKickPlayer,
  onStartGame,
  onCloseRoom,
}: LobbyViewProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [starting, setStarting] = useState(false);
  const [localName, setLocalName] = useState("");
  const [addingLocal, setAddingLocal] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const isHost = state.me.isHost;
  const isPassAndPlay = state.room.playModeCode === "PASS_AND_PLAY";
  const minPlayers = MIN_PLAYERS[state.room.gameTypeCode];
  const onlineCount = isPassAndPlay
    ? state.players.length
    : state.players.filter((p) => p.connectionStatus === "online").length;
  const reconnectingCount = isPassAndPlay
    ? 0
    : state.players.filter((p) => p.connectionStatus === "reconnecting").length;
  const offlineCount = isPassAndPlay
    ? 0
    : state.players.filter((p) => p.connectionStatus === "offline" && !p.isHost).length;
  const canStart = onlineCount >= minPlayers && reconnectingCount === 0;
  const currentSubModes = state.subModes.filter(
    (sm) => sm.gameTypeCode === state.room.gameTypeCode
  );
  const configurableMafiaRoles = state.mafiaRolesCatalog.filter(
    (r) => r.code !== "CIVILIAN" && (state.room.allowAdult || !r.isAdult)
  );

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

  const handleAddLocal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (localName.trim().length < 2 || state.players.length >= 15) return;
    setAddingLocal(true);
    try {
      await onAddLocalPlayer(localName.trim());
      setLocalName("");
      requestAnimationFrame(() => inputRef.current?.focus());
    } finally {
      setAddingLocal(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Room Code & QR Invite (or compact Pass & Play header) */}
      {isPassAndPlay ? (
        <div className="pact-surface rounded-3xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <span className="pact-well px-3 py-1 rounded-xl font-display text-sm font-extrabold tracking-widest">
                {state.room.code}
              </span>
              <span className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--accent)" }}>
                Один телефон на всех (Pass & Play)
              </span>
            </div>
            <p className="text-xs sm:text-sm" style={{ color: "var(--text-muted)" }}>
              Дополнительные телефоны и QR-код не нужны — добавьте участников ниже и передавайте устройство по кругу.
            </p>
          </div>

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
      ) : (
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
      )}

      {/* Networked Players Roster (Online / In-Person) */}
      {!isPassAndPlay && (
        <section className="pact-surface rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5" style={{ color: "var(--accent)" }} />
              <h2 className="font-display text-base sm:text-lg font-bold">
                Игроки ({state.players.length})
              </h2>
            </div>
            {!canStart && (
              <span className="text-xs font-semibold text-amber-400">
                {reconnectingCount > 0
                  ? `Переподключаются: ${reconnectingCount}`
                  : `Нужно минимум ${minPlayers} онлайн (сейчас ${onlineCount})`}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
            {state.players.map((p) => {
              const status = p.connectionStatus;
              return (
                <div
                  key={p.id}
                  className={`pact-well rounded-2xl p-3 flex items-center gap-2.5 transition ${
                    status === "offline" ? "opacity-60" : ""
                  }`}
                >
                  <div
                    className="w-9 h-9 rounded-xl flex items-center justify-center font-display font-bold text-sm text-white shrink-0"
                    style={{ backgroundColor: status === "offline" ? "#475569" : p.avatarColor }}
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
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          status === "online"
                            ? "bg-emerald-400"
                            : status === "reconnecting"
                              ? "bg-amber-400 animate-pulse"
                              : "bg-slate-500"
                        }`}
                      />
                      <span className="truncate">
                        {p.isHost
                          ? "Хост"
                          : status === "online"
                            ? "В сети"
                            : status === "reconnecting"
                              ? "Переподключается..."
                              : "Оффлайн"}
                      </span>
                    </div>
                  </div>
                  {isHost && !p.isHost && (
                    <button
                      type="button"
                      onClick={() => void onKickPlayer(p.id)}
                      className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-rose-500/20 text-rose-400 cursor-pointer shrink-0"
                      title={`Кикнуть ${p.nickname}`}
                      aria-label={`Кикнуть ${p.nickname}`}
                    >
                      <UserX className="w-4 h-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          {offlineCount > 0 && (
            <div className="pact-tone-warning rounded-xl px-3.5 py-2 text-xs font-medium border">
              Оффлайн-игроки ({offlineCount}) не попадут в матч и будут удалены при старте.
            </div>
          )}
        </section>
      )}

      {/* Host Settings */}
      <section className="pact-surface rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Sliders className="w-5 h-5" style={{ color: "var(--accent)" }} />
          <h2 className="font-display text-base sm:text-lg font-bold">
            {isHost ? "Настройки партии" : "Выбранный режим"}
          </h2>
        </div>

        {/* 1. Meeting Format (Play Mode) */}
        <div className="space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
            1. Формат встречи
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {PLAY_MODES.map((pm) => {
              const active = state.room.playModeCode === pm.code;
              return (
                <button
                  key={pm.code}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ playModeCode: pm.code })}
                  className={`p-3.5 rounded-2xl border text-left transition flex flex-col gap-1.5 ${
                    active ? "pact-btn-primary border-transparent" : "pact-well"
                  } ${isHost ? "cursor-pointer" : "opacity-80 cursor-default"}`}
                >
                  <div className="flex items-center gap-2 font-bold text-sm">
                    {pm.icon}
                    <span>{pm.title}</span>
                  </div>
                  <p className={`text-xs leading-snug ${active ? "opacity-90" : ""}`} style={!active ? { color: "var(--text-muted)" } : undefined}>
                    {pm.desc}
                  </p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Pass & Play Local Participants Block (directly under Meeting Format) */}
        {isPassAndPlay && (
          <div
            className="rounded-2xl p-4 sm:p-5 border-2 space-y-3.5"
            style={{
              borderColor: "var(--accent)",
              backgroundColor: "var(--accent-soft)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4" style={{ color: "var(--accent)" }} />
                <span className="font-display text-sm sm:text-base font-bold">
                  Участники за этим устройством ({state.players.length}/15)
                </span>
              </div>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-lg ${
                  canStart ? "pact-tone-badge-emerald" : "pact-tone-badge-amber"
                }`}
              >
                {canStart ? "Готово к старту" : `Нужно минимум ${minPlayers} чел.`}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {state.players.map((p) => (
                <div
                  key={p.id}
                  className="pact-surface rounded-xl p-2.5 flex items-center gap-2"
                >
                  <div
                    className="w-8 h-8 rounded-lg flex items-center justify-center font-display font-bold text-xs text-white shrink-0"
                    style={{ backgroundColor: p.avatarColor }}
                  >
                    {p.nickname.slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold truncate">{p.nickname}</div>
                    <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                      {p.isHost ? "Вы • Хост" : "Локальный игрок"}
                    </div>
                  </div>
                  {isHost && !p.isHost && (
                    <button
                      type="button"
                      onClick={() => onRemoveLocalPlayer(p.id)}
                      className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-rose-500/20 text-rose-400 cursor-pointer shrink-0"
                      title="Удалить игрока"
                      aria-label={`Удалить ${p.nickname}`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>

            {isHost && (
              <form onSubmit={handleAddLocal} className="flex flex-col sm:flex-row gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  maxLength={24}
                  value={localName}
                  disabled={state.players.length >= 15}
                  onChange={(e) => setLocalName(e.target.value)}
                  placeholder="Имя игрока..."
                  className="pact-surface flex-1 px-4 py-2.5 rounded-xl text-sm focus:outline-none focus:ring-2"
                />
                <button
                  type="submit"
                  disabled={addingLocal || localName.trim().length < 2 || state.players.length >= 15}
                  className="pact-btn-primary px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Добавить игрока</span>
                </button>
              </form>
            )}
          </div>
        )}

        {/* 2. Game Selector */}
        <div className="space-y-2.5">
          <div className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
            2. Игра
          </div>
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
        </div>

        {/* 3. Sub-mode Cards */}
        {currentSubModes.length > 0 && (
          <div className="space-y-2.5">
            <div className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
              3. Вариант правил
            </div>
            <div className={`grid grid-cols-1 ${currentSubModes.length === 3 ? "md:grid-cols-3" : "md:grid-cols-2"} gap-3`}>
              {currentSubModes.map((sm) => {
                const active = state.room.subModeCode === sm.code;
                return (
                  <button
                    key={sm.code}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateSettings({ subModeCode: sm.code })}
                    className={`rounded-2xl p-4 border text-left transition flex flex-col justify-between gap-2.5 ${
                      active ? "ring-2 pact-surface" : "pact-well"
                    } ${isHost ? "cursor-pointer" : "opacity-85 cursor-default"}`}
                    style={
                      active
                        ? { borderColor: "var(--accent)", backgroundColor: "var(--accent-soft)" }
                        : undefined
                    }
                  >
                    <div className="font-display text-sm font-bold">{sm.title}</div>
                    <div className="space-y-1.5 text-xs leading-relaxed">
                      <div>
                        <span className="font-bold" style={{ color: "var(--accent)" }}>Как играется: </span>
                        <span>{sm.howItPlays}</span>
                      </div>
                      <div>
                        <span className="font-bold" style={{ color: "var(--text-muted)" }}>Телефон в процессе: </span>
                        <span style={{ color: "var(--text-muted)" }}>{sm.phoneUsage}</span>
                      </div>
                      <div>
                        <span className="font-bold" style={{ color: "var(--text-muted)" }}>Для какой компании: </span>
                        <span style={{ color: "var(--text-muted)" }}>{sm.bestFor}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 4. 18+ Toggle */}
        <div className="pact-well rounded-2xl p-4 flex items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Flame className="w-4 h-4 text-rose-400" />
              <span>Контент 18+</span>
              <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full pact-tone-badge-rose">
                {state.room.allowAdult ? "ВКЛ" : "ВЫКЛ"}
              </span>
            </div>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              Пикантные карты и события Бункера, взрослые роли Мафии и острые темы Империи.
            </p>
          </div>
          <button
            type="button"
            disabled={!isHost}
            onClick={() => onUpdateSettings({ allowAdult: !state.room.allowAdult })}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold shrink-0 transition ${
              state.room.allowAdult ? "pact-btn-primary" : "pact-surface"
            } ${isHost ? "cursor-pointer" : "cursor-default"}`}
          >
            {state.room.allowAdult ? "Включено" : "Выключено"}
          </button>
        </div>

        {/* Empire Specific Settings */}
        {state.room.gameTypeCode === "EMPIRE" && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {/* Bot Decoy Words */}
              <div className="pact-well rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <Bot className="w-4 h-4" style={{ color: "var(--accent)" }} />
                    <span>Фальш-слова от сервера</span>
                  </div>
                  <span className="font-display text-sm font-extrabold" style={{ color: "var(--accent)" }}>
                    {state.room.botWordsCount === 0 ? "0" : `+${state.room.botWordsCount}`}
                  </span>
                </div>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Сервер тайно подмешает случайные слова-обманки из БД по выбранной теме и фильтру 18+.
                </p>
                <div className="grid grid-cols-6 gap-1.5">
                  {[0, 1, 2, 3, 4, 5].map((cnt) => (
                    <button
                      key={cnt}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ botWordsCount: cnt })}
                      className={`py-2 rounded-xl text-xs font-bold transition ${
                        state.room.botWordsCount === cnt ? "pact-btn-primary" : "pact-surface"
                      } ${isHost ? "cursor-pointer" : "cursor-default"}`}
                    >
                      {cnt === 0 ? "0" : `+${cnt}`}
                    </button>
                  ))}
                </div>
              </div>

              {/* Flash Duration 5 / 7 / 10 */}
              <div className="pact-well rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold">
                    <Timer className="w-4 h-4" style={{ color: "var(--accent)" }} />
                    <span>Длительность вспышки списка</span>
                  </div>
                  <span className="font-display text-sm font-extrabold shrink-0 whitespace-nowrap" style={{ color: "var(--accent)" }}>
                    {state.room.revealDurationSec} сек
                  </span>
                </div>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  На сколько секунд перемешанный список откроется перед автоматическим скрытием.
                </p>
                <div className="grid grid-cols-3 gap-2">
                  {[5, 7, 10].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ revealDurationSec: sec })}
                      className={`py-2 rounded-xl text-xs font-bold transition ${
                        state.room.revealDurationSec === sec ? "pact-btn-primary" : "pact-surface"
                      } ${isHost ? "cursor-pointer" : "cursor-default"}`}
                    >
                      {sec} сек
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {isHost && (
              <div className="pact-well rounded-2xl p-4 space-y-2.5">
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
                  placeholder="Или своя тема (необязательно)"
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
          </div>
        )}

        {/* Bunker Slots Config */}
        {state.room.gameTypeCode === "BUNKER" && (
          <div className="pact-well rounded-2xl p-4 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-sm font-bold">Число мест в бункере</div>
                <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                  По умолчанию ровно половина от игроков (сейчас:{" "}
                  {state.room.bunkerSlots
                    ? Math.min(state.room.bunkerSlots, Math.max(1, state.players.length - 1))
                    : Math.max(1, Math.floor(state.players.length / 2))}{" "}
                  мест)
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ bunkerSlots: null })}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                    state.room.bunkerSlots === null ? "pact-btn-primary" : "pact-surface"
                  } ${isHost ? "cursor-pointer" : "cursor-default"}`}
                >
                  Авто (½)
                </button>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((slots) => (
                  <button
                    key={slots}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateSettings({ bunkerSlots: slots })}
                    className={`w-8 py-1.5 rounded-xl text-xs font-bold transition ${
                      state.room.bunkerSlots === slots ? "pact-btn-primary" : "pact-surface"
                    } ${isHost ? "cursor-pointer" : "cursor-default"}`}
                  >
                    {slots}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Timer Config (for Bunker / Mafia) */}
        {state.room.gameTypeCode !== "EMPIRE" && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3 pact-well rounded-2xl p-4">
              <div>
                <div className="text-sm font-bold">
                  {state.room.gameTypeCode === "BUNKER"
                    ? "Время на выступление после вскрытия"
                    : "Время на дневное обсуждение"}
                </div>
                <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                  {state.room.gameTypeCode === "BUNKER"
                    ? "После вскрытия карты запускается речь игрока (для живой игры можно выбрать «Без таймера»)"
                    : "Длительность дневного обсуждения до перехода к суду"}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[30, 45, 60, 90, 0].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateSettings({ roundTimerSec: sec })}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                      state.room.roundTimerSec === sec ? "pact-btn-primary" : "pact-surface"
                    } ${isHost ? "cursor-pointer" : "cursor-default"}`}
                  >
                    {sec === 0 ? "Без таймера" : `${sec}с`}
                  </button>
                ))}
              </div>
            </div>

            {state.room.gameTypeCode === "BUNKER" && (
              <div className="flex flex-wrap items-center justify-between gap-3 pact-well rounded-2xl p-4">
                <div>
                  <div className="text-sm font-bold">Время на голосование</div>
                  <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Сколько длится тайное голосование и переголосование
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  {[45, 60, 90].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      disabled={!isHost}
                      onClick={() => onUpdateSettings({ voteTimerSec: sec })}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                        (state.room.voteTimerSec || 60) === sec ? "pact-btn-primary" : "pact-surface"
                      } ${isHost ? "cursor-pointer" : "cursor-default"}`}
                    >
                      {sec}с
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Mafia Role Config (including 18+ roles with rules) */}
        {state.room.gameTypeCode === "MAFIA" && (
          <div className="pact-well rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-bold">Состав ролей в Мафии</div>
              {!state.room.allowAdult && (
                <span className="text-[11px] font-semibold text-amber-400">
                  Включите 18+, чтобы открыть роли: Куртизанка, Стриптизёр, Адвокат мафии, Оборотень
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {configurableMafiaRoles.map((role) => {
                const count = state.mafiaConfig[role.code] ?? 0;
                return (
                  <div
                    key={role.code}
                    className="pact-surface rounded-xl p-3 flex flex-col justify-start gap-2 h-full"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={getMafiaRoleImage(role.code)}
                          alt={role.title}
                          className="w-10 h-14 rounded-lg object-cover border border-white/10 shrink-0"
                        />
                        <div className="flex items-center gap-1.5 text-xs font-bold flex-wrap min-w-0">
                          <span>{role.title}</span>
                          {role.isAdult && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded pact-tone-badge-rose shrink-0">
                              18+
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isHost && (
                          <button
                            type="button"
                            onClick={() =>
                              onUpdateSettings({
                                mafiaConfig: {
                                  ...state.mafiaConfig,
                                  [role.code]: Math.max(0, count - 1),
                                },
                              })
                            }
                            className="pact-well w-7 h-7 rounded-lg text-xs font-bold cursor-pointer"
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
                                  [role.code]: Math.min(4, count + 1),
                                },
                              })
                            }
                            className="pact-well w-7 h-7 rounded-lg text-xs font-bold cursor-pointer"
                          >
                            +
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] leading-snug w-full" style={{ color: "var(--text-muted)" }}>
                      {role.description}
                    </p>
                  </div>
                );
              })}
            </div>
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
                : reconnectingCount > 0
                  ? `Подождите переподключения (${reconnectingCount})`
                  : canStart
                    ? `Начать игру (${formatPlayersCount(onlineCount)})`
                    : isPassAndPlay
                      ? `Добавьте игроков (${state.players.length}/${minPlayers})`
                      : `Ждём онлайн-игроков (${onlineCount}/${minPlayers})`}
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
