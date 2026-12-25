"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Smartphone, UserX, Users, WifiOff } from "lucide-react";
import { TopBar } from "@/components/TopBar";
import { RulesModal } from "@/components/RulesModal";
import { ServerWakeBanner, parseJsonSafe } from "@/components/ServerWakeBanner";
import { LobbyView } from "@/components/LobbyView";
import { BunkerGame } from "@/components/games/BunkerGame";
import { MafiaGame } from "@/components/games/MafiaGame";
import { EmpireGame } from "@/components/games/EmpireGame";
import { getOrCreateClientId, saveRoomSession, useRoomSocket } from "@/hooks/useRoomSocket";
import { unlockAudioAndSpeech } from "@/lib/voiceNarrator";
import { OnlineChatPanel } from "@/components/chat/OnlineChatPanel";

export function RoomClient() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = String(params.code ?? "").toUpperCase();

  const {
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
  } = useRoomSocket(code);

  const [rulesOpen, setRulesOpen] = useState(false);
  const [joinNickname, setJoinNickname] = useState("");
  const [joining, setJoining] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [privacyHidden, setPrivacyHidden] = useState(false);
  const [tvMode, setTvMode] = useState(false);
  const [passShieldOpen, setPassShieldOpen] = useState(false);
  const [hostRosterOpen, setHostRosterOpen] = useState(false);
  const [kickConfirmTargetId, setKickConfirmTargetId] = useState<string | null>(null);
  const [kicking, setKicking] = useState(false);

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const prevStatusRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const prevActingIdRef = useRef<string | null>(null);
  const prevRewatchActiveRef = useRef<boolean>(false);

  // Sync per-game semantic accent token on body
  useEffect(() => {
    const gameKey = state?.room.gameTypeCode.toLowerCase() ?? "hub";
    document.body.setAttribute("data-game", gameKey);
    return () => {
      document.body.setAttribute("data-game", "hub");
    };
  }, [state?.room.gameTypeCode]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) {
      clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (kickedMessage) {
      router.replace("/");
    }
  }, [kickedMessage, router]);

  useEffect(() => {
    if (notice?.text) {
      showToast(notice.text);
    }
  }, [notice, showToast]);

  const handleDirectJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (joinNickname.trim().length < 2) {
      setError("Введите имя (от 2 символов).");
      return;
    }
    setJoining(true);
    try {
      const res = await fetch(`/api/rooms/${code}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname: joinNickname.trim(),
          clientId: getOrCreateClientId(),
        }),
      });
      const { data, error: parseError } = await parseJsonSafe<{
        code?: string;
        sessionToken?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data?.code || !data.sessionToken) {
        setError(data?.error ?? parseError ?? "Не удалось войти.");
        return;
      }
      saveRoomSession(data.code, data.sessionToken);
      connectWithToken(data.sessionToken);
    } catch {
      setError("Ошибка сети.");
    } finally {
      setJoining(false);
    }
  };

  const handleUpdateSettings = async (payload: Record<string, unknown>) => {
    const res = await emitWithAck("room:update-settings", payload);
    if (!res.ok && res.error) showToast(res.error);
  };

  const handleAddLocalPlayer = async (nickname: string) => {
    const res = await emitWithAck("room:add-local-player", { nickname });
    if (!res.ok && res.error) showToast(res.error);
  };

  const handleRemoveLocalPlayer = async (playerId: string) => {
    const res = await emitWithAck("room:remove-local-player", { playerId });
    if (!res.ok && res.error) showToast(res.error);
  };

  const handleKickPlayer = async (playerId: string) => {
    setKicking(true);
    try {
      const res = await emitWithAck("room:kick-player", { playerId });
      if (!res.ok && res.error) {
        showToast(res.error);
      } else if (res.note) {
        showToast(res.note);
      }
    } finally {
      setKicking(false);
      setKickConfirmTargetId(null);
    }
  };

  const handleSwitchPassPlayer = useCallback(
    async (playerId: string) => {
      setPassShieldOpen(true);
      const res = await emitWithAck("room:switch-pass-player", { playerId });
      if (!res.ok && res.error) showToast(res.error);
    },
    [emitWithAck, showToast]
  );

  const handleSwitchPassPlayerSilent = useCallback(
    async (playerId: string) => {
      const res = await emitWithAck("room:switch-pass-player", { playerId });
      if (!res.ok && res.error) showToast(res.error);
    },
    [emitWithAck, showToast]
  );

  useEffect(() => {
    if (!state) return;
    const status = state.room.statusCode;
    const phase = state.gameState?.phaseCode ?? null;
    const actingId = state.actingPlayer.id;
    const rewatchActive = Boolean(state.empire?.rewatchActive);

    const prevStatus = prevStatusRef.current;
    const prevPhase = prevPhaseRef.current;
    const prevActingId = prevActingIdRef.current;
    const prevRewatchActive = prevRewatchActiveRef.current;

    prevStatusRef.current = status;
    prevPhaseRef.current = phase;
    prevActingIdRef.current = actingId;
    prevRewatchActiveRef.current = rewatchActive;

    if (state.room.playModeCode !== "PASS_AND_PLAY" || !state.me.isHost || status !== "IN_PROGRESS") {
      return;
    }

    const isPublicScreen =
      phase === "BUNKER_SPEECH" ||
      phase === "BUNKER_DISCUSS" ||
      phase === "MAFIA_LAST_WORD" ||
      phase === "EMPIRE_COUNTDOWN" ||
      phase === "EMPIRE_MEMORIZE" ||
      phase === "EMPIRE_RESULT" ||
      phase === "BUNKER_RESULT" ||
      phase === "MAFIA_RESULT" ||
      phase === "MAFIA_MORNING" ||
      phase === "MAFIA_DAY" ||
      (phase === "EMPIRE_LIVE_PLAY" && !rewatchActive);

    if (isPublicScreen) {
      setPassShieldOpen(false);
      return;
    }

    if (
      prevStatus === "LOBBY" ||
      (prevActingId !== null && actingId !== prevActingId) ||
      (phase !== null && phase !== prevPhase) ||
      (rewatchActive && !prevRewatchActive)
    ) {
      setPassShieldOpen(true);
    }
  }, [state]);

  const handleStartGame = async () => {
    const res = await emitWithAck("room:start");
    if (!res.ok && res.error) showToast(res.error);
    else if (res.note) showToast(res.note);
  };

  const handlePlayAgain = async () => {
    setPrivacyHidden(false);
    setTvMode(false);
    setPassShieldOpen(false);
    const res = await emitWithAck("room:play-again");
    if (!res.ok && res.error) showToast(res.error);
  };

  const handleCloseRoom = async () => {
    const res = await emitWithAck("room:close");
    if (!res.ok && res.error) showToast(res.error);
  };

  const handleGameAction = async (payload: Record<string, unknown>) => {
    const res = await emitWithAck("game:action", {
      ...payload,
      ...(state?.room.playModeCode === "PASS_AND_PLAY"
        ? { actAsPlayerId: state.actingPlayer.id }
        : {}),
    });
    if (!res.ok && res.error) {
      showToast(res.error);
    } else if (res.note) {
      showToast(res.note);
    }
  };

  const isInPersonGame =
    state?.room.statusCode === "IN_PROGRESS" && state.room.playModeCode === "IN_PERSON";
  const isPassAndPlayGame =
    state?.room.statusCode === "IN_PROGRESS" && state.room.playModeCode === "PASS_AND_PLAY";

  if (closedMessage) {
    return (
      <div className="min-h-screen flex flex-col">
        <TopBar onOpenRules={() => setRulesOpen(true)} />
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="pact-surface rounded-3xl p-7 max-w-md w-full text-center space-y-4">
            <h1 className="font-display text-xl font-bold">Сессия завершена</h1>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              {closedMessage}
            </p>
            <button
              type="button"
              onClick={() => router.push("/")}
              className="pact-btn-primary w-full py-3.5 rounded-2xl font-bold text-sm cursor-pointer"
            >
              На главную
            </button>
          </div>
        </main>
      </div>
    );
  }

  const kickConfirmTarget = state?.players.find((p) => p.id === kickConfirmTargetId) ?? null;
  const offlineOrReconnectingCount =
    state?.players.filter((p) => !p.isHost && p.connectionStatus !== "online").length ?? 0;

  return (
    <div className="min-h-screen flex flex-col">
      <TopBar
        onOpenRules={() => setRulesOpen(true)}
        roomCode={code}
        isConnected={isConnected}
        showPrivacyToggle={isInPersonGame}
        privacyHidden={privacyHidden}
        onTogglePrivacy={() => setPrivacyHidden((v) => !v)}
        showTvToggle={isInPersonGame}
        tvMode={tvMode}
        onToggleTv={() => setTvMode((v) => !v)}
      />

      {!isConnected && state && (
        <div className="max-w-5xl w-full mx-auto px-4 mt-1">
          <div className="pact-tone-warning rounded-xl px-4 py-2 text-xs font-semibold border flex items-center gap-2">
            <WifiOff className="w-4 h-4" />
            <span>Соединение прервано — переподключаемся автоматически...</span>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[35] max-w-[calc(100vw-2rem)] text-center pointer-events-none pact-surface px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-bold border border-amber-500/40 shadow-xl">
          {toast}
        </div>
      )}

      {/* Privacy Curtain for IN_PERSON */}
      {privacyHidden && state && (
        <div
          className="fixed inset-0 z-[60] bg-black/95 backdrop-blur-md flex items-center justify-center p-6"
          onClick={() => setPrivacyHidden(false)}
        >
          <div className="pact-surface rounded-3xl p-8 max-w-sm w-full text-center space-y-4">
            <EyeOff className="w-10 h-10 mx-auto" style={{ color: "var(--accent)" }} />
            <h2 className="font-display text-xl font-bold">Экран скрыт от соседа</h2>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Личные карты и роли надёжно спрятаны. Нажмите кнопку ниже, когда будете готовы посмотреть.
            </p>
            <button
              type="button"
              onClick={() => setPrivacyHidden(false)}
              className="pact-btn-primary w-full py-3.5 rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Eye className="w-4 h-4" />
              <span>Вернуть экран</span>
            </button>
          </div>
        </div>
      )}

      {/* Pass & Play Handoff Shield */}
      {passShieldOpen && state && (
        <div className="fixed inset-0 z-[60] bg-black/95 backdrop-blur-md flex items-center justify-center p-6">
          <div className="pact-surface rounded-3xl p-8 max-w-sm w-full text-center space-y-5">
            <Smartphone className="w-10 h-10 mx-auto" style={{ color: "var(--accent)" }} />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                Режим «Один телефон на всех»
              </div>
              <h2 className="font-display text-2xl font-extrabold mt-1">
                Передайте телефон игроку {state.actingPlayer.nickname}
              </h2>
            </div>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Нажмите, чтобы посмотреть (никому не показывайте!)
            </p>
            <button
              type="button"
              onClick={() => {
                unlockAudioAndSpeech();
                setPassShieldOpen(false);
              }}
              className="pact-btn-primary w-full py-4 rounded-2xl font-bold text-base cursor-pointer"
            >
              Я {state.actingPlayer.nickname} — посмотреть экран
            </button>
          </div>
        </div>
      )}

      <div
        className={`flex-1 w-full mx-auto px-3 sm:px-4 py-3 sm:py-5 flex gap-5 ${
          tvMode
            ? "max-w-6xl"
            : state?.room.playModeCode === "ONLINE" && state.chat
              ? "max-w-7xl"
              : "max-w-5xl"
        }`}
      >
        <main
          className={`flex-1 min-w-0 ${
            !needsJoin && !closedMessage && state?.room.playModeCode === "ONLINE" && state.chat
              ? "pb-24 lg:pb-0"
              : ""
          }`}
        >
        {/* Host In-Game Player / Kick Panel (Online / In-Person) */}
        {state &&
          state.me.isHost &&
          state.room.statusCode === "IN_PROGRESS" &&
          state.room.playModeCode !== "PASS_AND_PLAY" && (
            <div className="pact-surface rounded-2xl p-3 mb-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setHostRosterOpen((v) => !v)}
                  className="flex items-center gap-2 text-xs font-bold cursor-pointer"
                >
                  <Users className="w-4 h-4" style={{ color: "var(--accent)" }} />
                  <span>Управление участниками ({state.players.length})</span>
                  {offlineOrReconnectingCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold pact-tone-badge-rose">
                      {offlineOrReconnectingCount} не в сети
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setHostRosterOpen((v) => !v)}
                  className="pact-well px-3 py-1 rounded-xl text-[11px] font-bold cursor-pointer"
                >
                  {hostRosterOpen ? "Скрыть" : "Открыть"}
                </button>
              </div>
              {hostRosterOpen && (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-1">
                  {state.players.map((p) => {
                    const status = p.connectionStatus;
                    return (
                      <div
                        key={p.id}
                        className={`pact-well rounded-xl px-3 py-2 flex items-center justify-between gap-2 ${
                          status === "offline" ? "opacity-70" : ""
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              status === "online"
                                ? "bg-emerald-400"
                                : status === "reconnecting"
                                  ? "bg-amber-400 animate-pulse"
                                  : "bg-slate-500"
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-bold truncate">
                              {p.nickname}
                              {!p.isAlive ? " (выбыл)" : ""}
                            </div>
                            <div className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                              {p.isHost
                                ? "Хост"
                                : status === "online"
                                  ? "В сети"
                                  : status === "reconnecting"
                                    ? "Переподключается..."
                                    : "Оффлайн"}
                            </div>
                          </div>
                        </div>
                        {!p.isHost && (
                          <button
                            type="button"
                            onClick={() => setKickConfirmTargetId(p.id)}
                            className="pact-tone-danger px-2.5 py-1.5 rounded-lg text-[11px] font-bold border hover:opacity-85 inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            <span>Кикнуть</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

        {/* Pass & Play Player Switcher Bar */}
        {isPassAndPlayGame && state && (
          <div className="pact-surface rounded-2xl p-2.5 sm:p-3 mb-3 sm:mb-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 overflow-hidden">
            <div className="flex items-center justify-between gap-2 text-xs font-bold">
              <div className="flex items-center gap-1.5 min-w-0">
                <Smartphone className="w-4 h-4 shrink-0" style={{ color: "var(--accent)" }} />
                <span className="truncate">За телефоном:</span>
                <span className="truncate" style={{ color: "var(--accent)" }}>
                  {state.actingPlayer.nickname}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const pool = state.players.filter((p) => p.isAlive);
                  const list = pool.length > 0 ? pool : state.players;
                  const idx = list.findIndex((p) => p.id === state.actingPlayer.id);
                  const next = list[(idx + 1) % list.length];
                  if (next) void handleSwitchPassPlayer(next.id);
                }}
                className="sm:hidden pact-btn-primary px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer shrink-0"
              >
                Дальше →
              </button>
            </div>
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0 sm:flex-wrap">
              {state.players.map((p) => {
                const active = p.id === state.actingPlayer.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSwitchPassPlayer(p.id)}
                    className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-xl text-xs font-bold cursor-pointer shrink-0 ${
                      active ? "pact-btn-primary" : "pact-well"
                    }`}
                  >
                    {p.nickname}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  const pool = state.players.filter((p) => p.isAlive);
                  const list = pool.length > 0 ? pool : state.players;
                  const idx = list.findIndex((p) => p.id === state.actingPlayer.id);
                  const next = list[(idx + 1) % list.length];
                  if (next) void handleSwitchPassPlayer(next.id);
                }}
                className="hidden sm:inline-flex pact-btn-primary px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer shrink-0"
              >
                Передать следующему →
              </button>
            </div>
          </div>
        )}

        {needsJoin ? (
          <div className="max-w-md mx-auto pact-surface rounded-3xl p-6 space-y-5 mt-6">
            <div>
              <span className="text-xs font-bold" style={{ color: "var(--accent)" }}>
                Комната {code}
              </span>
              <h1 className="font-display text-2xl font-extrabold mt-1">
                Вход в игру
              </h1>
              <p className="text-sm mt-1" style={{ color: "var(--text-muted)" }}>
                Представьтесь, чтобы присоединиться к столу.
              </p>
            </div>

            <form onSubmit={handleDirectJoin} className="space-y-4">
              <input
                type="text"
                maxLength={24}
                value={joinNickname}
                onChange={(e) => setJoinNickname(e.target.value)}
                placeholder="Ваше имя"
                className="pact-well w-full px-4 py-3.5 rounded-2xl text-base focus:outline-none focus:ring-2"
              />
              {error && (
                <div className="rounded-xl px-3.5 py-2.5 text-xs font-semibold bg-rose-500/15 text-rose-400">
                  {error}
                </div>
              )}
              <ServerWakeBanner active={joining} />
              <button
                type="submit"
                disabled={joining}
                className="pact-btn-primary w-full py-4 rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{joining ? "Подключение..." : "Присоединиться"}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        ) : !state ? (
          <div className="max-w-md mx-auto pact-surface rounded-3xl p-8 text-center mt-10 space-y-4">
            <div className="font-display text-base font-bold animate-pact-pulse">
              Загружаем комнату {code}...
            </div>
            <div className="text-left">
              <ServerWakeBanner active={true} />
            </div>
          </div>
        ) : state.room.statusCode === "LOBBY" ? (
          <LobbyView
            state={state}
            onUpdateSettings={handleUpdateSettings}
            onAddLocalPlayer={handleAddLocalPlayer}
            onRemoveLocalPlayer={handleRemoveLocalPlayer}
            onKickPlayer={handleKickPlayer}
            onStartGame={handleStartGame}
            onCloseRoom={handleCloseRoom}
          />
        ) : state.room.gameTypeCode === "BUNKER" ? (
          <BunkerGame
            state={state}
            tvMode={tvMode}
            overlaySuppressed={privacyHidden || passShieldOpen}
            onAction={handleGameAction}
            onPlayAgain={handlePlayAgain}
            onCloseRoom={handleCloseRoom}
          />
        ) : state.room.gameTypeCode === "MAFIA" ? (
          <MafiaGame
            state={state}
            tvMode={tvMode}
            overlaySuppressed={privacyHidden || passShieldOpen}
            onAction={handleGameAction}
            onSwitchPassPlayer={handleSwitchPassPlayerSilent}
            onPlayAgain={handlePlayAgain}
            onCloseRoom={handleCloseRoom}
          />
        ) : (
          <EmpireGame
            state={state}
            tvMode={tvMode}
            overlaySuppressed={privacyHidden || passShieldOpen}
            onAction={handleGameAction}
            onPlayAgain={handlePlayAgain}
            onCloseRoom={handleCloseRoom}
          />
        )}
        </main>

        {!needsJoin && !closedMessage && state && state.room.playModeCode === "ONLINE" && state.chat && (
          <OnlineChatPanel
            roomCode={state.room.code}
            myPlayerId={state.me.id}
            chatConfig={state.chat}
            onRoomClosed={markRoomClosed}
          />
        )}
      </div>

      {kickConfirmTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="pact-surface rounded-3xl p-6 max-w-sm w-full space-y-4">
            <h2 className="font-display text-lg font-extrabold">
              Исключить игрока {kickConfirmTarget.nickname} из текущей партии?
            </h2>
            <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
              Игрок будет удалён из матча, его ходы и голоса будут пересчитаны автоматически.
              {kickConfirmTarget.connectionStatus === "reconnecting" && (
                <span className="block mt-2 pact-tone-warning px-2.5 py-1.5 rounded-lg border font-semibold">
                  Внимание: игрок сейчас переподключается — возможно, он вернётся через несколько секунд.
                </span>
              )}
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={kicking}
                onClick={() => setKickConfirmTargetId(null)}
                className="pact-well py-3 rounded-2xl text-xs font-bold cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={kicking}
                onClick={() => void handleKickPlayer(kickConfirmTarget.id)}
                className="py-3 rounded-2xl text-xs font-bold bg-rose-500 text-white hover:bg-rose-600 cursor-pointer"
              >
                {kicking ? "Исключаем..." : "Исключить"}
              </button>
            </div>
          </div>
        </div>
      )}

      <RulesModal
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        initialGame={state?.room.gameTypeCode ?? "BUNKER"}
      />
    </div>
  );
}
