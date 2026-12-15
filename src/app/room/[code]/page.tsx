"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowRight, Eye, EyeOff, Smartphone, WifiOff } from "lucide-react";
import { TopBar } from "@/components/TopBar";
import { RulesModal } from "@/components/RulesModal";
import { LobbyView } from "@/components/LobbyView";
import { BunkerGame } from "@/components/games/BunkerGame";
import { MafiaGame } from "@/components/games/MafiaGame";
import { EmpireGame } from "@/components/games/EmpireGame";
import { saveRoomSession, useRoomSocket } from "@/hooks/useRoomSocket";

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const router = useRouter();
  const code = String(params.code ?? "").toUpperCase();

  const {
    state,
    isConnected,
    error,
    setError,
    closedMessage,
    needsJoin,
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

  const prevStatusRef = useRef<string | null>(null);
  const prevPhaseRef = useRef<string | null>(null);
  const prevActivePlayerIdRef = useRef<string | null>(null);

  // Sync per-game semantic accent token on body
  useEffect(() => {
    const gameKey = state?.room.gameTypeCode.toLowerCase() ?? "hub";
    document.body.setAttribute("data-game", gameKey);
    return () => {
      document.body.setAttribute("data-game", "hub");
    };
  }, [state?.room.gameTypeCode]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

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
        body: JSON.stringify({ nickname: joinNickname.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Не удалось войти.");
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

  const handleSwitchPassPlayer = useCallback(
    async (playerId: string) => {
      setPassShieldOpen(true);
      const res = await emitWithAck("room:switch-pass-player", { playerId });
      if (!res.ok && res.error) showToast(res.error);
    },
    [emitWithAck]
  );

  useEffect(() => {
    if (!state) return;
    const status = state.room.statusCode;
    const phase = state.gameState?.phaseCode ?? null;
    const activeId = state.gameState?.activePlayerId ?? null;

    const prevStatus = prevStatusRef.current;
    const prevPhase = prevPhaseRef.current;
    const prevActiveId = prevActivePlayerIdRef.current;

    prevStatusRef.current = status;
    prevPhaseRef.current = phase;
    prevActivePlayerIdRef.current = activeId;

    if (state.room.playModeCode !== "PASS_AND_PLAY" || !state.me.isHost || status !== "IN_PROGRESS") {
      return;
    }

    if (prevStatus === "LOBBY") {
      setPassShieldOpen(true);
    }

    const PUBLIC_PHASES = new Set([
      "EMPIRE_COUNTDOWN",
      "EMPIRE_MEMORIZE",
      "EMPIRE_LIVE_PLAY",
      "EMPIRE_RESULT",
      "BUNKER_RESULT",
      "MAFIA_RESULT",
      "MAFIA_MORNING",
      "MAFIA_DAY",
    ]);

    if (phase && phase !== prevPhase) {
      if (PUBLIC_PHASES.has(phase)) {
        setPassShieldOpen(false);
      } else if (phase === "BUNKER_VOTE" || phase === "BUNKER_TIEBREAK") {
        const voted = new Set(state.bunker?.votedPlayerIds ?? []);
        const firstUnvoted = state.players.find((p) => p.isAlive && !voted.has(p.id));
        if (firstUnvoted && firstUnvoted.id !== state.actingPlayer.id) {
          void handleSwitchPassPlayer(firstUnvoted.id);
        } else {
          setPassShieldOpen(true);
        }
      } else if (phase === "MAFIA_VOTE") {
        const voted = new Set(state.mafia?.votedPlayerIds ?? []);
        const firstUnvoted = state.players.find((p) => p.isAlive && !voted.has(p.id));
        if (firstUnvoted && firstUnvoted.id !== state.actingPlayer.id) {
          void handleSwitchPassPlayer(firstUnvoted.id);
        } else {
          setPassShieldOpen(true);
        }
      } else if (phase === "MAFIA_NIGHT") {
        const firstAlive = state.players.find((p) => p.isAlive);
        if (firstAlive && firstAlive.id !== state.actingPlayer.id) {
          void handleSwitchPassPlayer(firstAlive.id);
        } else {
          setPassShieldOpen(true);
        }
      } else if (phase === "EMPIRE_SUBMIT") {
        setPassShieldOpen(true);
      }
    }

    if (
      (phase === "BUNKER_REVEAL" || phase === "EMPIRE_GUESS") &&
      activeId &&
      activeId !== prevActiveId &&
      activeId !== state.actingPlayer.id
    ) {
      void handleSwitchPassPlayer(activeId);
    }
  }, [state, handleSwitchPassPlayer]);

  const handleStartGame = async () => {
    const res = await emitWithAck("room:start");
    if (!res.ok && res.error) showToast(res.error);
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

    if (res.ok && state?.room.playModeCode === "PASS_AND_PLAY" && state.me.isHost) {
      const action = String(payload.action ?? "");
      const alive = state.players.filter((p) => p.isAlive);
      if (action === "bunker:vote" && state.bunker) {
        const voted = new Set([...state.bunker.votedPlayerIds, state.actingPlayer.id]);
        const nextUnvoted = alive.find((p) => !voted.has(p.id));
        if (nextUnvoted) await handleSwitchPassPlayer(nextUnvoted.id);
      } else if (action === "mafia:vote" && state.mafia) {
        const voted = new Set([...state.mafia.votedPlayerIds, state.actingPlayer.id]);
        const nextUnvoted = alive.find((p) => !voted.has(p.id));
        if (nextUnvoted) await handleSwitchPassPlayer(nextUnvoted.id);
      } else if (action === "empire:submit" && state.empire) {
        const submitted = new Set([...state.empire.submittedPlayerIds, state.actingPlayer.id]);
        const nextUnsubmitted = state.players.find((p) => !submitted.has(p.id));
        if (nextUnsubmitted) await handleSwitchPassPlayer(nextUnsubmitted.id);
      } else if (action === "empire:vote-rewatch" && state.empire) {
        const voted = new Set([...state.empire.rewatchVotedPlayerIds, state.actingPlayer.id]);
        const nextUnvoted = state.players.find((p) => !voted.has(p.id));
        if (nextUnvoted) await handleSwitchPassPlayer(nextUnvoted.id);
      }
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
          <div className="rounded-xl px-4 py-2 text-xs font-semibold bg-amber-500/15 border border-amber-500/30 text-amber-300 flex items-center gap-2">
            <WifiOff className="w-4 h-4" />
            <span>Соединение прервано — переподключаемся автоматически...</span>
          </div>
        </div>
      )}

      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 pact-surface px-5 py-3 rounded-2xl text-sm font-bold border border-amber-500/40 shadow-xl">
          {toast}
        </div>
      )}

      {/* Privacy Curtain for IN_PERSON */}
      {privacyHidden && state && (
        <div
          className="fixed inset-0 z-40 bg-black/95 backdrop-blur-md flex items-center justify-center p-6"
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
        <div className="fixed inset-0 z-40 bg-black/95 backdrop-blur-md flex items-center justify-center p-6">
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
              onClick={() => setPassShieldOpen(false)}
              className="pact-btn-primary w-full py-4 rounded-2xl font-bold text-base cursor-pointer"
            >
              Я {state.actingPlayer.nickname} — посмотреть экран
            </button>
          </div>
        </div>
      )}

      <main className={`flex-1 w-full mx-auto px-4 py-5 ${tvMode ? "max-w-6xl" : "max-w-5xl"}`}>
        {/* Pass & Play Player Switcher Bar */}
        {isPassAndPlayGame && state && (
          <div className="pact-surface rounded-2xl p-3 mb-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold">
              <Smartphone className="w-4 h-4" style={{ color: "var(--accent)" }} />
              <span>Сейчас за телефоном:</span>
              <span style={{ color: "var(--accent)" }}>{state.actingPlayer.nickname}</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {state.players.map((p) => {
                const active = p.id === state.actingPlayer.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleSwitchPassPlayer(p.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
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
                className="pact-btn-primary px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer"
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
          <div className="max-w-md mx-auto pact-surface rounded-3xl p-8 text-center mt-10">
            <div className="font-display text-base font-bold animate-pact-pulse">
              Загружаем комнату {code}...
            </div>
          </div>
        ) : state.room.statusCode === "LOBBY" ? (
          <LobbyView
            state={state}
            onUpdateSettings={handleUpdateSettings}
            onAddLocalPlayer={handleAddLocalPlayer}
            onRemoveLocalPlayer={handleRemoveLocalPlayer}
            onStartGame={handleStartGame}
            onCloseRoom={handleCloseRoom}
          />
        ) : state.room.gameTypeCode === "BUNKER" ? (
          <BunkerGame
            state={state}
            tvMode={tvMode}
            onAction={handleGameAction}
            onPlayAgain={handlePlayAgain}
            onCloseRoom={handleCloseRoom}
          />
        ) : state.room.gameTypeCode === "MAFIA" ? (
          <MafiaGame
            state={state}
            tvMode={tvMode}
            onAction={handleGameAction}
            onPlayAgain={handlePlayAgain}
            onCloseRoom={handleCloseRoom}
          />
        ) : (
          <EmpireGame
            state={state}
            tvMode={tvMode}
            onAction={handleGameAction}
            onPlayAgain={handlePlayAgain}
            onCloseRoom={handleCloseRoom}
          />
        )}
      </main>

      <RulesModal
        open={rulesOpen}
        onClose={() => setRulesOpen(false)}
        initialGame={state?.room.gameTypeCode ?? "BUNKER"}
      />
    </div>
  );
}
