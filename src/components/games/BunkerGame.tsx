"use client";

import React, { useState } from "react";
import {
  ShieldAlert,
  Sparkles,
  CheckCircle2,
  Skull,
  Eye,
  Vote,
  RotateCcw,
  Trash2,
} from "lucide-react";
import type { BunkerCardView, RoomStatePayload } from "@/lib/types";
import { CountdownTimer } from "@/components/CountdownTimer";

interface BunkerGameProps {
  state: RoomStatePayload;
  onAction: (payload: Record<string, unknown>) => Promise<void>;
  onPlayAgain: () => Promise<void>;
  onCloseRoom: () => Promise<void>;
}

const BUNKER_PHASES = [
  { code: "BUNKER_CATASTROPHE", label: "Катастрофа" },
  { code: "BUNKER_REVEAL", label: "Вскрытие" },
  { code: "BUNKER_VOTE", label: "Голосование" },
  { code: "BUNKER_RESULT", label: "Финал" },
];

export function BunkerGame({
  state,
  onAction,
  onPlayAgain,
  onCloseRoom,
}: BunkerGameProps) {
  const bunker = state.bunker;
  const gs = state.gameState;
  const [specialCard, setSpecialCard] = useState<BunkerCardView | null>(null);
  const [specialTargetId, setSpecialTargetId] = useState<string>("");

  if (!bunker || !gs) return null;

  const isHost = state.me.isHost;
  const isMyTurn = gs.activePlayerId === state.me.id;
  const activePlayer = state.players.find((p) => p.id === gs.activePlayerId);
  const alivePlayers = state.players.filter((p) => p.isAlive);

  const handleUseSpecial = async () => {
    if (!specialCard) return;
    await onAction({
      action: "bunker:use-special",
      playerCardId: specialCard.id,
      targetPlayerId: specialTargetId || undefined,
    });
    setSpecialCard(null);
    setSpecialTargetId("");
  };

  return (
    <div className="space-y-5">
      {/* Phase Timeline */}
      <div className="pact-surface rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {BUNKER_PHASES.map((ph, idx) => {
            const active =
              gs.phaseCode === ph.code ||
              (gs.phaseCode === "BUNKER_TIEBREAK" && ph.code === "BUNKER_VOTE");
            return (
              <div
                key={ph.code}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap ${
                  active ? "pact-btn-primary" : "pact-well opacity-65"
                }`}
              >
                {idx + 1}. {ph.label}
              </div>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold px-2.5 py-1 rounded-lg pact-well">
            Раунд {gs.roundNumber} • Мест: {bunker.slotsTotal}
          </span>
          <CountdownTimer endsAt={gs.phaseEndsAt} />
        </div>
      </div>

      {/* Eliminated / Status Banner */}
      {bunker.lastEliminatedNickname && gs.phaseCode !== "BUNKER_RESULT" && (
        <div className="rounded-2xl px-4 py-3 text-sm font-semibold bg-amber-500/15 border border-amber-500/30 text-amber-300">
          {bunker.lastEliminatedNickname}
        </div>
      )}

      {/* Catastrophe & Bunker Dossier */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {bunker.catastrophe && (
          <div className="pact-surface rounded-3xl p-5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide" style={{ color: "var(--accent)" }}>
              <ShieldAlert className="w-4 h-4" />
              <span>Катастрофа снаружи</span>
            </div>
            <h2 className="font-display text-lg font-bold">{bunker.catastrophe.title}</h2>
            <p className="text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
              {bunker.catastrophe.description}
            </p>
            <p className="text-xs font-semibold pt-1" style={{ color: "var(--accent)" }}>
              {bunker.catastrophe.survivalRequirement}
            </p>
          </div>
        )}

        {bunker.facility && (
          <div className="pact-surface rounded-3xl p-5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--accent-secondary)" }}>
                Параметры убежища
              </span>
              <span className="text-xs font-bold pact-well px-2.5 py-1 rounded-lg">
                {bunker.facility.areaSqm} м² • Еды на {bunker.facility.foodMonths} мес.
              </span>
            </div>
            <h2 className="font-display text-lg font-bold">{bunker.facility.title}</h2>
            <p className="text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
              {bunker.facility.conditionNote}
            </p>
            <p className="text-xs font-semibold text-rose-400 pt-1">
              Проблема: {bunker.facility.problemDescription}
            </p>
          </div>
        )}
      </div>

      {/* Phase 0: Start Reveal Button */}
      {gs.phaseCode === "BUNKER_CATASTROPHE" && (
        <div className="pact-surface rounded-3xl p-6 text-center space-y-3">
          <h3 className="font-display text-lg font-bold">Изучите катастрофу и свои карты</h3>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            В 1-м раунде каждый обязан вскрыть свою карту «Профессия» и доказать полезность.
          </p>
          {isHost && (
            <button
              type="button"
              onClick={() => onAction({ action: "bunker:begin-reveal" })}
              className="pact-btn-primary px-6 py-3.5 rounded-2xl font-bold text-sm cursor-pointer"
            >
              Начать 1-й раунд вскрытия
            </button>
          )}
        </div>
      )}

      {/* Phase: Reveal Turn Banner */}
      {gs.phaseCode === "BUNKER_REVEAL" && (
        <div
          className="rounded-2xl p-4 border flex items-center justify-between gap-3"
          style={{
            backgroundColor: isMyTurn ? "var(--accent-soft)" : "var(--bg-surface)",
            borderColor: isMyTurn ? "var(--accent)" : "var(--border-subtle)",
          }}
        >
          <div>
            <div className="font-display text-sm sm:text-base font-bold">
              {isMyTurn
                ? "Ваш ход! Вскройте 1 карту на телефоне"
                : `Сейчас выступает: ${activePlayer?.nickname ?? "..."}`}
            </div>
            <div className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
              {gs.roundNumber === 1
                ? "В первом раунде обязательно вскрывается Профессия."
                : "Выберите любую закрытую характеристику."}
            </div>
          </div>
        </div>
      )}

      {/* Phase: Secret Voting / Tiebreak */}
      {(gs.phaseCode === "BUNKER_VOTE" || gs.phaseCode === "BUNKER_TIEBREAK") && (
        <section className="pact-surface rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Vote className="w-5 h-5" style={{ color: "var(--accent)" }} />
              <h3 className="font-display text-base sm:text-lg font-bold">
                {gs.phaseCode === "BUNKER_TIEBREAK"
                  ? "Переголосование (ничья!)"
                  : "Тайное голосование на изгнание"}
              </h3>
            </div>
            <span className="text-xs font-bold pact-well px-2.5 py-1 rounded-lg">
              Проголосовали: {bunker.votedPlayerIds.length}/{alivePlayers.length}
            </span>
          </div>

          {!state.me.isAlive ? (
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Вы изгнаны и наблюдаете за голосованием.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {alivePlayers
                .filter((p) => p.id !== state.me.id)
                .filter((p) =>
                  gs.phaseCode === "BUNKER_TIEBREAK"
                    ? bunker.tieCandidates.includes(p.id)
                    : true
                )
                .map((candidate) => {
                  const selected = bunker.myVoteTargetId === candidate.id;
                  return (
                    <button
                      key={candidate.id}
                      type="button"
                      onClick={() =>
                        onAction({ action: "bunker:vote", targetPlayerId: candidate.id })
                      }
                      className={`p-4 rounded-2xl border text-left font-bold flex items-center justify-between transition cursor-pointer ${
                        selected ? "pact-btn-primary border-transparent" : "pact-well"
                      }`}
                    >
                      <span>{candidate.nickname}</span>
                      {selected && <CheckCircle2 className="w-5 h-5" />}
                    </button>
                  );
                })}
            </div>
          )}
        </section>
      )}

      {/* Finale Verdict */}
      {gs.phaseCode === "BUNKER_RESULT" && (
        <section className="pact-surface rounded-3xl p-6 text-center space-y-4">
          <h2 className="font-display text-2xl font-extrabold" style={{ color: "var(--accent)" }}>
            Итоги Бункера
          </h2>
          <p className="text-base leading-relaxed max-w-xl mx-auto">
            {gs.winnerSummary}
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {alivePlayers.map((p) => (
              <span
                key={p.id}
                className="px-3.5 py-2 rounded-xl text-sm font-bold"
                style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
              >
                В бункере: {p.nickname}
              </span>
            ))}
          </div>
          {isHost && (
            <div className="flex flex-wrap justify-center gap-3 pt-3">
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
                <span>Закрыть и очистить комнату</span>
              </button>
            </div>
          )}
        </section>
      )}

      {/* My Cards (Hand) */}
      <section className="pact-surface rounded-3xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold">Ваши карты</h3>
          {!state.me.isAlive && (
            <span className="text-xs font-bold text-rose-400 inline-flex items-center gap-1">
              <Skull className="w-4 h-4" /> Вы изгнаны
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {bunker.myCards.map((card) => {
            const isSpecial = card.categoryCode === "SPECIAL_ACTION";
            const canReveal =
              state.me.isAlive &&
              gs.phaseCode === "BUNKER_REVEAL" &&
              isMyTurn &&
              !card.isRevealed &&
              !isSpecial &&
              (gs.roundNumber > 1 || card.isMandatoryFirstRound);

            const canUseSpecial =
              state.me.isAlive &&
              isSpecial &&
              !card.isUsed &&
              gs.phaseCode !== "BUNKER_RESULT";

            return (
              <div
                key={card.id}
                className={`rounded-2xl p-4 border flex flex-col justify-between gap-3 ${
                  card.isRevealed ? "pact-well" : "pact-surface"
                }`}
                style={
                  canReveal
                    ? { borderColor: "var(--accent)" }
                    : undefined
                }
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-[11px] font-bold uppercase" style={{ color: "var(--accent)" }}>
                      {card.categoryLabel}
                    </span>
                    {card.isRevealed && (
                      <span className="text-[11px] font-semibold text-emerald-400 inline-flex items-center gap-1">
                        <Eye className="w-3 h-3" /> Вскрыта
                      </span>
                    )}
                  </div>
                  <div className="font-bold text-sm">{card.title}</div>
                  <p className="text-xs mt-1 leading-relaxed" style={{ color: "var(--text-muted)" }}>
                    {card.detail}
                  </p>
                </div>

                {canReveal && (
                  <button
                    type="button"
                    onClick={() =>
                      onAction({ action: "bunker:reveal-card", playerCardId: card.id })
                    }
                    className="pact-btn-primary w-full py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Вскрыть карту
                  </button>
                )}

                {canUseSpecial && (
                  <button
                    type="button"
                    onClick={() => setSpecialCard(card)}
                    className="pact-well w-full py-2.5 rounded-xl text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:opacity-85 cursor-pointer"
                    style={{ color: "var(--accent)" }}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Применить карту</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Other Players' Revealed Cards */}
      <section className="pact-surface rounded-3xl p-5 space-y-3">
        <h3 className="font-display text-base font-bold">Стол игроков</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {state.players.map((p) => {
            const revealed = bunker.revealedCardsByPlayer[p.id] ?? [];
            return (
              <div
                key={p.id}
                className={`pact-well rounded-2xl p-4 space-y-2 ${
                  !p.isAlive ? "opacity-55" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-sm">
                    <span
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: p.avatarColor }}
                    />
                    <span>{p.nickname}</span>
                  </div>
                  <span className="text-xs font-semibold">
                    {p.isAlive ? "В игре" : "Изгнан"}
                  </span>
                </div>
                {revealed.length === 0 ? (
                  <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                    Пока нет вскрытых карт
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {revealed.map((c) => (
                      <span
                        key={c.id}
                        className="pact-surface px-2.5 py-1 rounded-lg text-xs"
                        title={c.detail}
                      >
                        <strong style={{ color: "var(--accent)" }}>{c.categoryLabel}:</strong>{" "}
                        {c.title}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Special Card Modal */}
      {specialCard && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="pact-surface w-full max-w-md rounded-3xl p-6 space-y-4">
            <h3 className="font-display text-lg font-bold">{specialCard.title}</h3>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              {specialCard.detail}
            </p>

            {specialCard.actionEffectCode !== "CHANGE_CATASTROPHE" && (
              <div className="space-y-2">
                <label className="block text-xs font-bold">Выберите цель:</label>
                <select
                  value={specialTargetId}
                  onChange={(e) => setSpecialTargetId(e.target.value)}
                  className="pact-well w-full px-3.5 py-3 rounded-xl text-sm"
                >
                  <option value="">— Выберите игрока —</option>
                  {alivePlayers
                    .filter((p) =>
                      specialCard.actionEffectCode === "HEAL_PLAYER"
                        ? true
                        : p.id !== state.me.id
                    )
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nickname}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setSpecialCard(null)}
                className="pact-well py-3 rounded-xl text-sm font-semibold cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={handleUseSpecial}
                className="pact-btn-primary py-3 rounded-xl text-sm font-bold cursor-pointer"
              >
                Активировать
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
