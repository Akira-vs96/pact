"use client";

import React, { useState } from "react";
import { Crown, Send, Sparkles, ArrowRight, RotateCcw, Trash2, Check } from "lucide-react";
import type { RoomStatePayload } from "@/lib/types";
import { CountdownTimer } from "@/components/CountdownTimer";

interface EmpireGameProps {
  state: RoomStatePayload;
  onAction: (payload: Record<string, unknown>) => Promise<void>;
  onPlayAgain: () => Promise<void>;
  onCloseRoom: () => Promise<void>;
}

export function EmpireGame({
  state,
  onAction,
  onPlayAgain,
  onCloseRoom,
}: EmpireGameProps) {
  const empire = state.empire;
  const gs = state.gameState;

  const [wordInput, setWordInput] = useState("");
  const [targetId, setTargetId] = useState("");
  const [guessWord, setGuessWord] = useState("");

  if (!empire || !gs) return null;

  const isHost = state.me.isHost;
  const myEmperorId = empire.allegiances[state.me.id] ?? state.me.id;
  const isMyTurn = gs.activePlayerId === myEmperorId && gs.activePlayerId === state.me.id;
  const activeEmperor = state.players.find((p) => p.id === gs.activePlayerId);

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

  return (
    <div className="space-y-5">
      {/* Header / Theme */}
      <div className="pact-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold uppercase" style={{ color: "var(--accent)" }}>
            Тема: {empire.theme?.title ?? "Свободная тема"}
          </div>
          <div className="font-display text-base font-bold mt-0.5">{gs.phaseLabel}</div>
        </div>
        <CountdownTimer endsAt={gs.phaseEndsAt} />
      </div>

      {empire.lastEventNote && gs.phaseCode !== "EMPIRE_RESULT" && (
        <div
          className="rounded-2xl px-4 py-3 text-sm font-semibold border"
          style={{
            backgroundColor: "var(--accent-soft)",
            borderColor: "var(--accent)",
          }}
        >
          {empire.lastEventNote}
        </div>
      )}

      {/* Phase 1: Submit Secret Word */}
      {gs.phaseCode === "EMPIRE_SUBMIT" && (
        <section className="pact-surface rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold">Загадайте слово или персонажа</h3>
            <span className="text-xs font-bold pact-well px-2.5 py-1 rounded-lg">
              Готовы: {empire.submittedCount}/{empire.totalPlayers}
            </span>
          </div>

          {empire.theme && (
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              {empire.theme.description} • {empire.theme.exampleHint}
            </p>
          )}

          {empire.hasSubmitted ? (
            <div className="pact-well rounded-2xl p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Ваше загаданное слово:
                </div>
                <div className="font-display text-lg font-bold" style={{ color: "var(--accent)" }}>
                  {empire.myWord}
                </div>
              </div>
              <Check className="w-6 h-6 text-emerald-400" />
            </div>
          ) : (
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

      {/* Phase 2: Memorize Word Wall */}
      {gs.phaseCode === "EMPIRE_MEMORIZE" && (
        <section className="pact-surface rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-lg font-bold">Запоминайте список!</h3>
              <p className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
                Скоро список скроется, и начнётся захват империй.
              </p>
            </div>
            {isHost && (
              <button
                type="button"
                onClick={() => onAction({ action: "empire:begin-guess" })}
                className="pact-btn-primary px-4 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>К угадыванию</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {empire.memorizeList.map((item) => (
              <div
                key={item.displayOrder}
                className="pact-well rounded-2xl p-3.5 text-center font-bold text-sm"
              >
                {item.wordDisplay}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Phase 3: Guess & Conquer */}
      {gs.phaseCode === "EMPIRE_GUESS" && (
        <section className="pact-surface rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Crown className="w-5 h-5" style={{ color: "var(--accent)" }} />
            <h3 className="font-display text-base sm:text-lg font-bold">
              {isMyTurn
                ? "Ваш ход! Выберите цель и угадайте её слово"
                : `Ходит Император: ${activeEmperor?.nickname ?? "..."}`}
            </h3>
          </div>

          {isMyTurn ? (
            <form onSubmit={handleGuess} className="space-y-4">
              <div>
                <label className="block text-xs font-bold mb-2">
                  Кого пытаетесь присоединить:
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {state.players
                    .filter((p) => (empire.allegiances[p.id] ?? p.id) !== myEmperorId)
                    .map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setTargetId(p.id)}
                        className={`p-3 rounded-xl border text-sm font-bold cursor-pointer ${
                          targetId === p.id ? "pact-btn-primary border-transparent" : "pact-well"
                        }`}
                      >
                        {p.nickname}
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
              {myEmperorId === gs.activePlayerId
                ? `Вы вассал Императора ${activeEmperor?.nickname}. Подсказывайте ему!`
                : "Ожидайте хода активного Императора."}
            </div>
          )}
        </section>
      )}

      {/* Finale */}
      {gs.phaseCode === "EMPIRE_RESULT" && (
        <section className="pact-surface rounded-3xl p-6 text-center space-y-4">
          <Crown className="w-10 h-10 mx-auto" style={{ color: "var(--accent)" }} />
          <h2 className="font-display text-2xl font-extrabold" style={{ color: "var(--accent)" }}>
            Империя объединена!
          </h2>
          <p className="text-base leading-relaxed max-w-xl mx-auto">
            {gs.winnerSummary}
          </p>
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

      {/* Empire Allegiance Map */}
      <section className="pact-surface rounded-3xl p-5 space-y-3">
        <h3 className="font-display text-base font-bold">Карта Империй</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {Object.entries(empiresByEmperor).map(([empId, members]) => {
            const emperor = state.players.find((p) => p.id === empId);
            const vassals = members.filter((m) => m.id !== empId);
            return (
              <div key={empId} className="pact-well rounded-2xl p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <Crown className="w-4 h-4" style={{ color: "var(--accent)" }} />
                    <span>{emperor?.nickname ?? "Император"}</span>
                  </div>
                  <span className="text-xs font-bold opacity-75">
                    Сила: {members.length}
                  </span>
                </div>
                {vassals.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {vassals.map((v) => (
                      <span
                        key={v.id}
                        className="pact-surface px-2.5 py-1 rounded-lg text-xs font-medium"
                      >
                        {v.nickname}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
