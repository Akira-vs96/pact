"use client";

import React, { useEffect, useState } from "react";
import {
  Crown,
  Send,
  Sparkles,
  ArrowRight,
  RotateCcw,
  Trash2,
  Check,
  Eye,
  EyeOff,
  ThumbsUp,
  ThumbsDown,
  Bot,
  Flag,
} from "lucide-react";
import type { RoomStatePayload } from "@/lib/types";
import { CountdownTimer } from "@/components/CountdownTimer";
import { ActionCallout, type ActionCalloutPayload } from "@/components/ActionCallout";
import { triggerTurnFeedback } from "@/lib/turnAlerts";

interface EmpireGameProps {
  state: RoomStatePayload;
  tvMode?: boolean;
  overlaySuppressed?: boolean;
  onAction: (payload: Record<string, unknown>) => Promise<void>;
  onPlayAgain: () => Promise<void>;
  onCloseRoom: () => Promise<void>;
}

export function EmpireGame({
  state,
  tvMode = false,
  overlaySuppressed = false,
  onAction,
  onPlayAgain,
  onCloseRoom,
}: EmpireGameProps) {
  const empire = state.empire;
  const gs = state.gameState;
  const me = state.actingPlayer;

  const [wordInput, setWordInput] = useState("");
  const [targetId, setTargetId] = useState("");
  const [guessWord, setGuessWord] = useState("");
  const [countdownNum, setCountdownNum] = useState<number>(5);
  const [flashSecLeft, setFlashSecLeft] = useState<number>(0);
  const [callout, setCallout] = useState<ActionCalloutPayload | null>(null);

  const guessFormRef = React.useRef<HTMLDivElement | null>(null);
  const prevTurnKeyRef = React.useRef<string>("");
  const prevRewatchRef = React.useRef<boolean>(false);

  const dismissCallout = React.useCallback(() => setCallout(null), []);

  // Live 5-4-3-2-1 countdown during EMPIRE_COUNTDOWN
  useEffect(() => {
    if (gs?.phaseCode !== "EMPIRE_COUNTDOWN" || !gs.phaseEndsAt) return;
    const update = () => {
      const left = Math.max(1, Math.ceil((new Date(gs.phaseEndsAt!).getTime() - Date.now()) / 1000));
      setCountdownNum(left);
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [gs?.phaseCode, gs?.phaseEndsAt]);

  // Live flash countdown, haptic vibration & sound cue
  useEffect(() => {
    if (!empire?.flashEndsAt) {
      setFlashSecLeft(0);
      return;
    }
    if (!overlaySuppressed) {
      triggerTurnFeedback({ tone: "flash", pattern: [100, 50, 100] });
    }
    const update = () => {
      const left = Math.max(0, Math.ceil((new Date(empire.flashEndsAt!).getTime() - Date.now()) / 1000));
      setFlashSecLeft(left);
    };
    update();
    const id = setInterval(update, 250);
    return () => clearInterval(id);
  }, [empire?.flashEndsAt, overlaySuppressed]);

  // Signal: Emperor's turn in EMPIRE_GUESS
  useEffect(() => {
    if (!empire || !gs || tvMode || gs.phaseCode !== "EMPIRE_GUESS") return;
    const myEmperorId = empire.allegiances[me.id] ?? me.id;
    const isTurn = gs.activePlayerId === myEmperorId && gs.activePlayerId === me.id;
    if (!isTurn) {
      prevTurnKeyRef.current = "";
      return;
    }
    const key = `${me.id}:${empire.lastEventNote ?? "start"}`;
    if (prevTurnKeyRef.current !== key) {
      prevTurnKeyRef.current = key;
      setCallout({
        id: `empire-turn-${key}`,
        tone: "turn",
        title: "Ваша очередь, Император! Выберите цель и слово",
        subtitle: "Угадайте слово соперника, чтобы присоединить его Империю.",
        actionLabel: "К ходу",
        onAction: () => {
          guessFormRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        },
      });
      if (!overlaySuppressed) {
        triggerTurnFeedback({ tone: "ping", pattern: [80, 40, 80] });
      }
      requestAnimationFrame(() => {
        guessFormRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    }
  }, [empire, gs, tvMode, me.id, overlaySuppressed]);

  // Signal: Rewatch majority vote started in EMPIRE_FLASH
  useEffect(() => {
    if (!empire || !gs || tvMode) return;
    const active = Boolean(gs.phaseCode === "EMPIRE_LIVE_PLAY" && empire.rewatchActive);
    if (active && !prevRewatchRef.current && empire.myRewatchVote === null) {
      setCallout({
        id: `empire-rewatch-${Date.now()}`,
        tone: "vote",
        title: "Пора голосовать! Запрошен повторный показ списка (5 сек)",
        subtitle: "Проголосуйте «За показ» или «Против».",
        actionLabel: "Понятно",
      });
      if (!overlaySuppressed) {
        triggerTurnFeedback({ tone: "vote", pattern: [100, 50, 100] });
      }
    }
    prevRewatchRef.current = active;
  }, [empire, gs, tvMode, overlaySuppressed]);

  if (!empire || !gs) return null;

  const isHost = state.me.isHost;
  const myEmperorId = empire.allegiances[me.id] ?? me.id;
  const isMyTurn = gs.activePlayerId === myEmperorId && gs.activePlayerId === me.id;
  const activeEmperor = state.players.find((p) => p.id === gs.activePlayerId);
  const flashVisible = empire.memorizeList.length > 0 && flashSecLeft > 0;

  // Group players by their Emperor
  const empiresByEmperor: Record<string, typeof state.players> = {};
  for (const p of state.players) {
    const empId = empire.allegiances[p.id] ?? p.id;
    if (!empiresByEmperor[empId]) empiresByEmperor[empId] = [];
    empiresByEmperor[empId].push(p);
  }

  const handleSubmitWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!wordInput.trim()) return;
    await onAction({ action: "empire:submit", word: wordInput.trim() });
    setWordInput("");
  };

  const handleGuess = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetId || !guessWord.trim()) return;
    await onAction({
      action: "empire:guess",
      targetPlayerId: targetId,
      word: guessWord.trim(),
    });
    setGuessWord("");
  };

  const isMissEvent = Boolean(
    empire.lastEventNote &&
      (empire.lastEventNote.startsWith("Промах") || empire.lastEventNote.includes("ошибся"))
  );
  const isCaptureEvent = Boolean(
    empire.lastEventNote &&
      (empire.lastEventNote.includes("угадал") || empire.lastEventNote.includes("присоединил"))
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      <ActionCallout
        callout={callout}
        suppressed={overlaySuppressed}
        onDismiss={dismissCallout}
      />

      {/* Header / Theme */}
      <div className="pact-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase" style={{ color: "var(--accent)" }}>
            Тема: {empire.theme?.title ?? "Свободная тема"}
          </div>
          <div className="font-display text-base font-bold mt-0.5">{gs.phaseLabel}</div>
        </div>
        <div className="flex items-center gap-2">
          {empire.botWordsCount > 0 && (
            <span className="text-xs font-bold px-2.5 py-1 rounded-lg pact-well inline-flex items-center gap-1">
              <Bot className="w-3.5 h-3.5" style={{ color: "var(--accent)" }} />
              +{empire.botWordsCount} от сервера
            </span>
          )}
          {gs.phaseCode !== "EMPIRE_COUNTDOWN" && <CountdownTimer endsAt={gs.phaseEndsAt} />}
        </div>
      </div>

      {empire.lastEventNote && gs.phaseCode !== "EMPIRE_RESULT" && (
        <div
          className={`rounded-2xl px-4 py-3 text-xs sm:text-sm font-bold border-2 flex items-start gap-2.5 ${
            isCaptureEvent
              ? "pact-tone-success"
              : isMissEvent
                ? "pact-tone-danger"
                : "pact-tone-warning"
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{empire.lastEventNote}</span>
        </div>
      )}

      {/* Phase 1: Submit Secret Word(s) */}
      {gs.phaseCode === "EMPIRE_SUBMIT" && (
        <section className="pact-surface rounded-3xl p-5 sm:p-6 space-y-4">
          {!tvMode && !empire.hasSubmitted && (
            <div className="pact-tone-warning rounded-xl px-3 py-2 text-xs font-extrabold border flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping shrink-0" />
              <span>Ваша очередь — загадайте слово</span>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base sm:text-lg font-bold">
              Загадайте слово или персонажа
            </h3>
            <span className="text-xs font-bold pact-well px-2.5 py-1 rounded-lg shrink-0 whitespace-nowrap">
              Слов готово: {empire.submittedCount}/{empire.totalRequiredWords}
            </span>
          </div>

          {empire.theme && (
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              {empire.theme.description} • {empire.theme.exampleHint}
            </p>
          )}

          {!tvMode && empire.myWord && (
            <div className="pact-well rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Ваше загаданное слово:
                </div>
                <div className="flex flex-wrap gap-2 mt-1.5">
                  <span
                    className="font-display text-base font-bold px-3 py-1 rounded-xl pact-surface"
                    style={{ color: "var(--accent)" }}
                  >
                    {empire.myWord}
                  </span>
                </div>
              </div>
              {empire.hasSubmitted && <Check className="w-6 h-6 text-emerald-400" />}
            </div>
          )}

          {!tvMode && !empire.hasSubmitted && (
            <form onSubmit={handleSubmitWord} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                maxLength={80}
                value={wordInput}
                onChange={(e) => setWordInput(e.target.value)}
                placeholder="Введите имя или слово..."
                className="pact-well flex-1 px-4 py-3.5 rounded-2xl text-base focus:outline-none focus:ring-2"
              />
              <button
                type="submit"
                className="pact-btn-primary px-6 py-3.5 rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Отправить</span>
              </button>
            </form>
          )}
        </section>
      )}

      {/* Phase 2a: 5-4-3-2-1 Countdown */}
      {gs.phaseCode === "EMPIRE_COUNTDOWN" && (
        <section className="pact-surface rounded-3xl p-8 sm:p-12 text-center space-y-4">
          <div className="text-xs font-bold uppercase tracking-widest" style={{ color: "var(--accent)" }}>
            Приготовьтесь запоминать
          </div>
          <div
            className="font-display text-7xl sm:text-8xl font-extrabold tabular-nums"
            style={{ color: "var(--accent)" }}
          >
            {countdownNum}
          </div>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            Список всех слов появится всего на {state.room.revealDurationSec} секунд и автоматически закроется!
          </p>
        </section>
      )}

      {/* Phase 2b / Rewatch Flash: Memorize Word Wall */}
      {(gs.phaseCode === "EMPIRE_MEMORIZE" || (gs.phaseCode === "EMPIRE_LIVE_PLAY" && flashVisible)) && (
        <section className="pact-surface rounded-3xl p-5 sm:p-6 space-y-4 border-2" style={{ borderColor: "var(--accent)" }}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-lg font-bold flex items-center gap-2">
                <Eye className="w-5 h-5 shrink-0" style={{ color: "var(--accent)" }} />
                <span>Запоминайте список!</span>
              </h3>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
                Скоро список автоматически скроется со всех экранов.
              </p>
            </div>
            {isHost && gs.phaseCode === "EMPIRE_MEMORIZE" && (
              <button
                type="button"
                onClick={() => onAction({ action: "empire:begin-guess" })}
                className="pact-btn-primary px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Скрыть сейчас</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {empire.memorizeList.map((item) => (
              <div
                key={item.displayOrder}
                className="pact-well rounded-2xl p-3.5 text-center font-bold text-sm sm:text-base"
              >
                {item.wordDisplay}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Phase 3a: Live Play (Flash Memory Mode - No Phones Needed!) */}
      {gs.phaseCode === "EMPIRE_LIVE_PLAY" && !flashVisible && (
        <section className="pact-surface rounded-3xl p-6 sm:p-8 text-center space-y-5">
          <EyeOff className="w-10 h-10 mx-auto opacity-75" style={{ color: "var(--accent)" }} />
          <div className="space-y-1.5">
            <h3 className="font-display text-xl sm:text-2xl font-extrabold">
              Список скрыт — играйте вживую!
            </h3>
            <p className="text-sm max-w-md mx-auto" style={{ color: "var(--text-muted)" }}>
              Отложите телефоны, спрашивайте друг друга и захватывайте вассалов устно.
              {empire.botWordsCount > 0 && ` В списке спрятаны ${empire.botWordsCount} слов(а)-приманки от сервера!`}
            </p>
          </div>

          {/* Rewatch Majority Vote */}
          {empire.rewatchActive ? (
            <div className="pact-well rounded-2xl p-5 max-w-md mx-auto space-y-3">
              <div className="font-display text-sm font-bold">
                Голосование за повторный показ (5 сек)
              </div>
              <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                За: {empire.rewatchYesCount} • Против: {empire.rewatchNoCount} (нужно большинство из {empire.totalPlayers})
              </div>
              {!tvMode && (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onAction({ action: "empire:vote-rewatch", voteYes: true })}
                    className={`py-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      empire.myRewatchVote === true ? "pact-btn-primary" : "pact-surface"
                    }`}
                  >
                    <ThumbsUp className="w-4 h-4" />
                    <span>За показ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onAction({ action: "empire:vote-rewatch", voteYes: false })}
                    className={`py-3 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      empire.myRewatchVote === false ? "bg-rose-500 text-white" : "pact-surface"
                    }`}
                  >
                    <ThumbsDown className="w-4 h-4" />
                    <span>Против</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap justify-center gap-3">
              {!tvMode && (
                <button
                  type="button"
                  onClick={() => onAction({ action: "empire:request-rewatch" })}
                  className="pact-well px-5 py-3.5 rounded-2xl text-sm font-bold inline-flex items-center gap-2 hover:opacity-85 cursor-pointer"
                >
                  <Eye className="w-4 h-4" style={{ color: "var(--accent)" }} />
                  <span>Запросить повторный просмотр списка</span>
                </button>
              )}

              {isHost && (
                <button
                  type="button"
                  onClick={() => onAction({ action: "empire:finish-live" })}
                  className="pact-btn-primary px-5 py-3.5 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                >
                  <Flag className="w-4 h-4" />
                  <span>Завершить и показать ответы</span>
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {/* Phase 3b: Guess & Conquer (Interactive / Multi-Spy) */}
      {gs.phaseCode === "EMPIRE_GUESS" && (
        <section ref={guessFormRef} className="pact-surface rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Crown className="w-5 h-5" style={{ color: "var(--accent)" }} />
            <h3 className="font-display text-base sm:text-lg font-bold">
              {!tvMode && isMyTurn
                ? "Ваш ход! Выберите цель и угадайте её слово"
                : `Ходит Император: ${activeEmperor?.nickname ?? "..."}`}
            </h3>
          </div>

          {!tvMode && isMyTurn ? (
            <form onSubmit={handleGuess} className="space-y-4">
              <div>
                <label className="block text-xs font-bold mb-2">
                  Кого пытаетесь присоединить:
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {state.players
                    .filter((p) => {
                      const empId = empire.allegiances[p.id] ?? p.id;
                      return empId !== myEmperorId && empId === p.id;
                    })
                    .map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setTargetId(p.id)}
                        className={`p-3 rounded-xl border text-sm font-bold cursor-pointer min-w-0 break-words ${
                          targetId === p.id ? "pact-btn-primary border-transparent" : "pact-well"
                        }`}
                      >
                        {p.nickname}
                        {state.room.playModeCode !== "PASS_AND_PLAY" &&
                          p.connectionStatus !== "online" && (
                            <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-slate-500/20 opacity-80">
                              {p.connectionStatus === "reconnecting" ? "Переподкл." : "Оффлайн"}
                            </span>
                          )}
                      </button>
                    ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-2">
                  Выберите слово из оставшихся (или введите вручную):
                </label>
                <div className="flex flex-wrap gap-1.5 mb-2.5">
                  {empire.remainingWords.map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setGuessWord(w)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                        guessWord === w ? "pact-btn-primary" : "pact-well"
                      }`}
                    >
                      {w}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={guessWord}
                  onChange={(e) => setGuessWord(e.target.value)}
                  placeholder="Загаданное слово соперника..."
                  className="pact-well w-full px-4 py-3 rounded-2xl text-sm focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={!targetId || !guessWord.trim()}
                className="pact-btn-primary w-full py-3.5 rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                <span>Назвать слово</span>
              </button>
            </form>
          ) : (
            <div className="pact-well rounded-2xl p-4 text-sm" style={{ color: "var(--text-muted)" }}>
              {!tvMode && myEmperorId === gs.activePlayerId
                ? `Сейчас ходит ваш Император ${activeEmperor?.nickname} — подсказывайте!`
                : "Ожидайте хода активного Императора."}
            </div>
          )}
        </section>
      )}

      {/* Finale */}
      {gs.phaseCode === "EMPIRE_RESULT" && (
        <section className="pact-surface rounded-3xl p-6 text-center space-y-5">
          <Crown className="w-10 h-10 mx-auto" style={{ color: "var(--accent)" }} />
          <h2 className="font-display text-2xl font-extrabold" style={{ color: "var(--accent)" }}>
            Итоги Империи
          </h2>
          <p className="text-base leading-relaxed max-w-xl mx-auto">
            {gs.winnerSummary}
          </p>

          {empire.memorizeList.length > 0 && (
            <div className="text-left space-y-2 pt-2">
              <div className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--text-muted)" }}>
                Все слова партии
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {empire.memorizeList.map((item) => (
                  <div
                    key={item.displayOrder}
                    className="pact-well rounded-xl p-3 flex flex-col items-start gap-1 min-w-0 text-xs font-bold"
                  >
                    <span className="break-words w-full leading-snug">{item.wordDisplay}</span>
                    {item.isBot && (
                      <span className="px-1.5 py-0.5 rounded pact-tone-badge-amber text-[10px] font-extrabold">
                        Фальш-слово
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {isHost && (
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={onPlayAgain}
                className="pact-btn-primary px-5 py-3 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Сыграть ещё</span>
              </button>
              <button
                type="button"
                onClick={onCloseRoom}
                className="pact-well px-5 py-3 rounded-2xl text-sm font-semibold text-rose-400 inline-flex items-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Закрыть комнату</span>
              </button>
            </div>
          )}
        </section>
      )}

      {/* Empire Allegiance Tree (shown in Interactive / Multi-Spy / Result) */}
      {(gs.phaseCode === "EMPIRE_GUESS" || gs.phaseCode === "EMPIRE_RESULT") && (
        <section className="pact-surface rounded-3xl p-5 space-y-3">
          <h3 className="font-display text-base font-bold">Дерево Империй</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {Object.entries(empiresByEmperor).map(([empId, members]) => {
              const emperor = state.players.find((p) => p.id === empId);
              const vassals = members.filter((m) => m.id !== empId);
              return (
                <div key={empId} className="pact-well rounded-2xl p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-bold text-sm">
                      <Crown className="w-4 h-4" style={{ color: "var(--accent)" }} />
                      <span>{emperor?.nickname ?? "Император"}</span>
                    </div>
                    <span className="text-xs font-bold px-2 py-0.5 rounded-lg pact-surface">
                      Сила: {members.length}
                    </span>
                  </div>
                  {vassals.length > 0 ? (
                    <div className="pl-3 border-l-2 space-y-1.5" style={{ borderColor: "var(--accent)" }}>
                      {vassals.map((v) => (
                        <div
                          key={v.id}
                          className="pact-surface px-2.5 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 mr-1.5"
                        >
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: v.avatarColor }} />
                          <span>Вассал: {v.nickname}</span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                      Пока без вассалов
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
