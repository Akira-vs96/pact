"use client";

import React, { useEffect, useState } from "react";
import {
  ShieldAlert,
  Sparkles,
  CheckCircle2,
  Skull,
  Eye,
  Vote,
  RotateCcw,
  Trash2,
  Zap,
  ChevronDown,
  ChevronUp,
  Table2,
} from "lucide-react";
import type { BunkerCardView, RoomStatePayload } from "@/lib/types";
import { CountdownTimer } from "@/components/CountdownTimer";
import { BUNKER_BOARD_IMAGES, getBunkerCategoryImage } from "@/lib/bunkerCardArt";

interface BunkerGameProps {
  state: RoomStatePayload;
  tvMode?: boolean;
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
  tvMode = false,
  onAction,
  onPlayAgain,
  onCloseRoom,
}: BunkerGameProps) {
  const bunker = state.bunker;
  const gs = state.gameState;
  const me = state.actingPlayer;

  const [specialCard, setSpecialCard] = useState<BunkerCardView | null>(null);
  const [specialTargetId, setSpecialTargetId] = useState<string>("");
  const [eventsExpanded, setEventsExpanded] = useState(false);
  const [voteExpired, setVoteExpired] = useState(false);

  const isPassAndPlay = state.room.playModeCode === "PASS_AND_PLAY";
  const isVotingPhase =
    gs?.phaseCode === "BUNKER_VOTE" || gs?.phaseCode === "BUNKER_TIEBREAK";

  useEffect(() => {
    if (!isVotingPhase || isPassAndPlay || !gs?.phaseEndsAt) {
      setVoteExpired(false);
      return;
    }
    const check = () => {
      setVoteExpired(Date.now() > new Date(gs.phaseEndsAt!).getTime());
    };
    check();
    const id = setInterval(check, 500);
    return () => clearInterval(id);
  }, [isVotingPhase, isPassAndPlay, gs?.phaseEndsAt]);

  if (!bunker || !gs) return null;

  const isHost = state.me.isHost;
  const isMyTurn = gs.activePlayerId === me.id;
  const activePlayer = state.players.find((p) => p.id === gs.activePlayerId);
  const alivePlayers = state.players.filter((p) => p.isAlive);
  const latestEvent = bunker.events[0] ?? null;
  const olderEvents = bunker.events.slice(1);
  const matrixCategories = bunker.categories.filter((c) => c.code !== "SPECIAL_ACTION");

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

  const needsTarget = (effect: string | null) =>
    effect !== "CHANGE_CATASTROPHE" && effect !== "TRIGGER_EVENT";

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
            Раунд {gs.roundNumber} ({bunker.isVotingRound ? "голосование" : "без изгнания"}) • Мест: {bunker.slotsTotal}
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

      {/* Hardcore Round Event Highlight */}
      {latestEvent && (
        <section className="pact-surface rounded-3xl p-5 border-2 space-y-3" style={{ borderColor: "var(--accent)" }}>
          <div className="h-28 sm:h-32 w-full rounded-2xl overflow-hidden relative border border-white/10">
            <img
              src={BUNKER_BOARD_IMAGES.EVENT}
              alt="Событие в бункере"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
            <div className="absolute bottom-2.5 left-3 right-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide" style={{ color: "var(--accent)" }}>
                <Zap className="w-4 h-4" />
                <span>Событие в бункере • Раунд {latestEvent.roundNumber}</span>
                {latestEvent.isAdult && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[10px]">
                    18+
                  </span>
                )}
              </div>
              {olderEvents.length > 0 && (
                <button
                  type="button"
                  onClick={() => setEventsExpanded((v) => !v)}
                  className="text-xs font-semibold inline-flex items-center gap-1 opacity-90 hover:opacity-100 cursor-pointer"
                >
                  <span>История ({olderEvents.length})</span>
                  {eventsExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                </button>
              )}
            </div>
          </div>
          <h3 className="font-display text-base sm:text-lg font-bold">{latestEvent.title}</h3>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
            {latestEvent.description}
          </p>
          <p className="text-xs font-semibold" style={{ color: "var(--accent)" }}>
            Влияние: {latestEvent.impactNote}
          </p>

          {eventsExpanded && olderEvents.length > 0 && (
            <div className="pt-2 border-t space-y-2" style={{ borderColor: "var(--border-subtle)" }}>
              {olderEvents.map((ev) => (
                <div key={ev.id} className="pact-well rounded-xl p-3 text-xs space-y-0.5">
                  <div className="font-bold">
                    Раунд {ev.roundNumber}: {ev.title}
                  </div>
                  <div style={{ color: "var(--text-muted)" }}>{ev.impactNote}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Catastrophe & Bunker Dossier */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {bunker.catastrophe && (
          <div className="pact-surface rounded-3xl p-5 space-y-3">
            <div className="h-32 w-full rounded-2xl overflow-hidden relative border border-white/10">
              <img
                src={BUNKER_BOARD_IMAGES.CATASTROPHE}
                alt={bunker.catastrophe.title}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
              <div className="absolute bottom-2.5 left-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wide" style={{ color: "var(--accent)" }}>
                <ShieldAlert className="w-4 h-4" />
                <span>Катастрофа снаружи</span>
              </div>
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
          <div className="pact-surface rounded-3xl p-5 space-y-3">
            <div className="h-32 w-full rounded-2xl overflow-hidden relative border border-white/10">
              <img
                src={BUNKER_BOARD_IMAGES.FACILITY}
                alt={bunker.facility.title}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
              <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--accent-secondary)" }}>
                  Параметры убежища
                </span>
                <span className="text-xs font-bold bg-black/65 backdrop-blur-xs px-2.5 py-1 rounded-lg border border-white/10">
                  {bunker.facility.areaSqm} м² • Еды на {bunker.facility.foodMonths} мес.
                </span>
              </div>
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
            {bunker.noVoteRounds > 0 && (
              <>
                {" "}
                Первые {bunker.noVoteRounds === 1 ? "раунд" : `${bunker.noVoteRounds} раунда`} проходят без голосования — только вскрытие карт и обсуждение.
              </>
            )}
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
            backgroundColor: !tvMode && isMyTurn ? "var(--accent-soft)" : "var(--bg-surface)",
            borderColor: !tvMode && isMyTurn ? "var(--accent)" : "var(--border-subtle)",
          }}
        >
          <div>
            <div className="font-display text-sm sm:text-base font-bold">
              {!tvMode && isMyTurn
                ? "Ваш ход! Вскройте 1 карту на телефоне"
                : `Сейчас выступает: ${activePlayer?.nickname ?? "..."}`}
            </div>
            <div className="text-xs mt-0.5" style={{ color: "var(--text-muted)" }}>
              {gs.roundNumber === 1
                ? "В первом раунде обязательно вскрывается Профессия."
                : "Выберите любую закрытую характеристику."}{" "}
              {!bunker.isVotingRound
                ? "В этом раунде голосования нет — только вскрытие карт и обсуждение."
                : "После круга вскрытия пройдёт тайное голосование."}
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

          {tvMode ? (
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Игроки голосуют со своих телефонов...
            </p>
          ) : !me.isAlive ? (
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Вы изгнаны и наблюдаете за голосованием.
            </p>
          ) : (
            <div className="space-y-3">
              {!isPassAndPlay && (
                <p className="text-xs font-semibold" style={{ color: voteExpired ? "#fb7185" : "var(--text-muted)" }}>
                  {voteExpired
                    ? "Время голосования вышло — подводим итоги..."
                    : "На голосование даётся 1 минута. После истечения времени голос нельзя будет отдать."}
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {alivePlayers
                  .filter((p) => p.id !== me.id)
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
                        disabled={voteExpired}
                        onClick={() =>
                          onAction({ action: "bunker:vote", targetPlayerId: candidate.id })
                        }
                        className={`p-4 rounded-2xl border text-left font-bold flex items-center justify-between transition ${
                          selected ? "pact-btn-primary border-transparent" : "pact-well"
                        } ${voteExpired ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
                      >
                        <span>{candidate.nickname}</span>
                        {selected && <CheckCircle2 className="w-5 h-5" />}
                      </button>
                    );
                  })}
              </div>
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

      {/* My Cards (Hidden in TV Mode) */}
      {!tvMode && (
        <section className="pact-surface rounded-3xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold">Ваши карты ({me.nickname})</h3>
            {!me.isAlive && (
              <span className="text-xs font-bold text-rose-400 inline-flex items-center gap-1">
                <Skull className="w-4 h-4" /> Вы изгнаны
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {bunker.myCards.map((card) => {
              const isSpecial = card.categoryCode === "SPECIAL_ACTION";
              const canReveal =
                me.isAlive &&
                gs.phaseCode === "BUNKER_REVEAL" &&
                isMyTurn &&
                !card.isRevealed &&
                !isSpecial &&
                (gs.roundNumber > 1 || card.isMandatoryFirstRound);

              const canUseSpecial =
                me.isAlive &&
                isSpecial &&
                !card.isUsed &&
                gs.phaseCode !== "BUNKER_RESULT";

              return (
                <div
                  key={card.id}
                  className={`rounded-2xl p-4 border flex flex-col justify-between gap-3 ${
                    card.isRevealed ? "pact-well" : "pact-surface"
                  }`}
                  style={canReveal ? { borderColor: "var(--accent)" } : undefined}
                >
                  <div className="space-y-2.5">
                    <div className="h-24 w-full rounded-xl overflow-hidden relative border border-white/10 bg-black/40">
                      <img
                        src={getBunkerCategoryImage(card.categoryCode)}
                        alt={card.categoryLabel}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                      <span
                        className="absolute bottom-2 left-2.5 text-[11px] font-bold uppercase tracking-wide"
                        style={{ color: "var(--accent)" }}
                      >
                        {card.categoryLabel}
                      </span>
                      {card.isRevealed && (
                        <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/65 text-[10px] font-semibold text-emerald-400 inline-flex items-center gap-1 border border-emerald-500/30">
                          <Eye className="w-3 h-3" /> Вскрыта
                        </span>
                      )}
                    </div>
                    <div className="font-bold text-sm">{card.title}</div>
                    <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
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
      )}

      {/* Summary Matrix Table (Players × Categories) */}
      <section className="pact-surface rounded-3xl p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Table2 className="w-5 h-5" style={{ color: "var(--accent)" }} />
          <h3 className="font-display text-base font-bold">Сводная таблица стола</h3>
        </div>

        <div className="overflow-x-auto rounded-2xl border" style={{ borderColor: "var(--border-subtle)" }}>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="pact-well">
                <th className="p-3 font-bold sticky left-0 z-10 pact-well min-w-[130px]">
                  Игрок
                </th>
                {matrixCategories.map((cat) => (
                  <th key={cat.code} className="p-3 font-bold whitespace-nowrap min-w-[130px]">
                    {cat.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {state.players.map((p) => {
                const revealed = bunker.revealedCardsByPlayer[p.id] ?? [];
                const byCat = new Map(revealed.map((c) => [c.categoryCode, c]));
                return (
                  <tr
                    key={p.id}
                    className={`border-t ${!p.isAlive ? "opacity-45" : ""}`}
                    style={{ borderColor: "var(--border-subtle)" }}
                  >
                    <td className="p-3 font-bold sticky left-0 z-10 pact-surface whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: p.avatarColor }}
                        />
                        <span className={!p.isAlive ? "line-through" : ""}>{p.nickname}</span>
                        {!isPassAndPlay && p.connectionStatus !== "online" && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-500/25 text-slate-300">
                            {p.connectionStatus === "reconnecting" ? "Переподкл." : "Оффлайн"}
                          </span>
                        )}
                      </div>
                    </td>
                    {matrixCategories.map((cat) => {
                      const card = byCat.get(cat.code);
                      return (
                        <td key={cat.code} className="p-3 align-top" title={card?.detail}>
                          {card ? (
                            <span className="font-semibold">{card.title}</span>
                          ) : (
                            <span style={{ color: "var(--text-muted)" }}>—</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Special Card Modal */}
      {specialCard && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="pact-surface w-full max-w-md rounded-3xl p-6 space-y-4">
            <img
              src={getBunkerCategoryImage(specialCard.categoryCode)}
              alt={specialCard.categoryLabel}
              className="h-32 w-full rounded-2xl object-cover border border-white/10"
            />
            <h3 className="font-display text-lg font-bold">{specialCard.title}</h3>
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              {specialCard.detail}
            </p>

            {needsTarget(specialCard.actionEffectCode) && (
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
                        : p.id !== me.id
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
