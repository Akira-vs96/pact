"use client";

import React, { useEffect, useState } from "react";
import {
  Eye,
  EyeOff,
  Moon,
  Sun,
  Skull,
  Vote,
  ArrowRight,
  RotateCcw,
  Trash2,
  ShieldCheck,
} from "lucide-react";
import type { RoomStatePayload } from "@/lib/types";
import { CountdownTimer } from "@/components/CountdownTimer";

interface MafiaGameProps {
  state: RoomStatePayload;
  onAction: (payload: Record<string, unknown>) => Promise<void>;
  onPlayAgain: () => Promise<void>;
  onCloseRoom: () => Promise<void>;
}

export function MafiaGame({
  state,
  onAction,
  onPlayAgain,
  onCloseRoom,
}: MafiaGameProps) {
  const mafia = state.mafia;
  const gs = state.gameState;
  const [peeking, setPeeking] = useState(false);

  // Subtle vibration/audio cue on phase transition
  useEffect(() => {
    if (!gs?.phaseCode) return;
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      if (gs.phaseCode === "MAFIA_NIGHT" || gs.phaseCode === "MAFIA_MORNING") {
        navigator.vibrate?.(120);
      }
    }
  }, [gs?.phaseCode]);

  if (!mafia || !gs) return null;

  const isHost = state.me.isHost;
  const alivePlayers = state.players.filter((p) => p.isAlive);
  const isNight = gs.phaseCode === "MAFIA_NIGHT" || gs.phaseCode === "MAFIA_MEET";
  const myRoleCode = mafia.myRole?.code ?? "CIVILIAN";
  const canActAtNight =
    state.me.isAlive &&
    gs.phaseCode === "MAFIA_NIGHT" &&
    ["MAFIA", "DON", "COMMISSIONER", "DOCTOR", "MANIAC"].includes(myRoleCode);

  const nominatedIds = new Set(mafia.nominations.map((n) => n.nomineeId));
  const voteCandidates =
    nominatedIds.size > 0
      ? alivePlayers.filter((p) => nominatedIds.has(p.id))
      : alivePlayers;

  return (
    <div
      className={`space-y-5 rounded-3xl transition-colors duration-500 ${
        isNight ? "p-3 sm:p-5 bg-black/45 border border-white/10" : ""
      }`}
    >
      {/* Phase Bar */}
      <div className="pact-surface rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {isNight ? (
            <Moon className="w-5 h-5 text-rose-400" />
          ) : (
            <Sun className="w-5 h-5 text-amber-400" />
          )}
          <div>
            <div className="font-display text-sm sm:text-base font-bold">
              {gs.phaseLabel}
            </div>
            <div className="text-xs" style={{ color: "var(--text-muted)" }}>
              День {gs.roundNumber} • В живых: {alivePlayers.length}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <CountdownTimer endsAt={gs.phaseEndsAt} />
          {isHost && gs.phaseCode !== "MAFIA_RESULT" && (
            <button
              type="button"
              onClick={() => onAction({ action: "mafia:next-phase" })}
              className="pact-btn-primary px-3.5 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Далее</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Hold-to-Peek Secret Role Card */}
      <section className="pact-surface rounded-3xl p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
              Ваша тайная роль (удерживайте, чтобы подсмотреть)
            </div>
            {peeking && mafia.myRole ? (
              <div className="mt-2 space-y-1">
                <div className="font-display text-xl font-extrabold" style={{ color: "var(--accent)" }}>
                  {mafia.myRole.title}
                </div>
                <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
                  {mafia.myRole.description}
                </p>
                {mafia.mafiaAllies.length > 0 && (
                  <p className="text-xs font-semibold text-rose-400 pt-1">
                    Союзники:{" "}
                    {mafia.mafiaAllies.map((a) => `${a.nickname} (${a.roleTitle})`).join(", ")}
                  </p>
                )}
              </div>
            ) : (
              <div className="font-display text-lg font-bold mt-1 opacity-60">
                ••••••••••••
              </div>
            )}
          </div>

          <button
            type="button"
            onPointerDown={() => setPeeking(true)}
            onPointerUp={() => setPeeking(false)}
            onPointerLeave={() => setPeeking(false)}
            onClick={() => setPeeking((v) => !v)}
            className="pact-well px-4 py-3 rounded-2xl text-xs font-bold inline-flex items-center gap-2 shrink-0 select-none cursor-pointer"
          >
            {peeking ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            <span>{peeking ? "Скрыть" : "Показать"}</span>
          </button>
        </div>

        {mafia.myNightActionResult && (
          <div className="mt-3 rounded-xl px-3.5 py-2.5 text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>Последняя проверка: {mafia.myNightActionResult}</span>
          </div>
        )}
      </section>

      {/* Morning / Status Report */}
      {mafia.morningReport && gs.phaseCode !== "MAFIA_RESULT" && (
        <div className="pact-surface rounded-2xl p-4 border-l-4" style={{ borderLeftColor: "var(--accent)" }}>
          <div className="text-sm font-bold">{mafia.morningReport}</div>
        </div>
      )}

      {/* Phase: MAFIA_MEET */}
      {gs.phaseCode === "MAFIA_MEET" && (
        <section className="pact-surface rounded-3xl p-6 text-center space-y-2">
          <h3 className="font-display text-lg font-bold">Первая ночь — Знакомство</h3>
          <p className="text-sm" style={{ color: "var(--text-muted)" }}>
            {mafia.myRole?.team === "MAFIA"
              ? "Запомните своих союзников по клану. Мирные жители сейчас спят."
              : "Город спит. Мафия знакомится друг с другом."}
          </p>
        </section>
      )}

      {/* Phase: MAFIA_DAY (Nominations) */}
      {gs.phaseCode === "MAFIA_DAY" && (
        <section className="pact-surface rounded-3xl p-5 space-y-4">
          <h3 className="font-display text-base font-bold">
            Дневное обсуждение — выдвижение на суд
          </h3>
          {!state.me.isAlive ? (
            <p className="text-sm text-rose-400">Вы выбыли и наблюдаете за игрой.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {alivePlayers
                .filter((p) => p.id !== state.me.id)
                .map((p) => {
                  const isNominated = nominatedIds.has(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        onAction({ action: "mafia:nominate", targetPlayerId: p.id })
                      }
                      className={`p-3.5 rounded-2xl border flex items-center justify-between text-sm font-bold cursor-pointer ${
                        isNominated ? "pact-btn-primary border-transparent" : "pact-well"
                      }`}
                    >
                      <span>{p.nickname}</span>
                      <span className="text-xs">
                        {isNominated ? "Выдвинут" : "Выдвинуть"}
                      </span>
                    </button>
                  );
                })}
            </div>
          )}
        </section>
      )}

      {/* Phase: MAFIA_VOTE */}
      {gs.phaseCode === "MAFIA_VOTE" && (
        <section className="pact-surface rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Vote className="w-5 h-5" style={{ color: "var(--accent)" }} />
              <h3 className="font-display text-base font-bold">Дневное голосование</h3>
            </div>
            <span className="text-xs font-bold pact-well px-2.5 py-1 rounded-lg">
              {mafia.votedPlayerIds.length}/{alivePlayers.length}
            </span>
          </div>

          {!state.me.isAlive ? (
            <p className="text-sm text-rose-400">Мёртвые игроки не голосуют.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {voteCandidates.map((p) => {
                const selected = mafia.myVoteTargetId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onAction({ action: "mafia:vote", targetPlayerId: p.id })}
                    className={`p-4 rounded-2xl border flex items-center justify-between text-sm font-bold cursor-pointer ${
                      selected ? "pact-btn-primary border-transparent" : "pact-well"
                    }`}
                  >
                    <span>{p.nickname}</span>
                    {selected && <span className="text-xs">Ваш голос</span>}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Phase: MAFIA_NIGHT */}
      {gs.phaseCode === "MAFIA_NIGHT" && (
        <section className="pact-surface rounded-3xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-base font-bold">Ночь в городе</h3>
            <span className="text-xs font-bold pact-well px-2.5 py-1 rounded-lg">
              Ходов: {mafia.nightDoneCount}/{mafia.nightTotalActors}
            </span>
          </div>

          {!state.me.isAlive ? (
            <p className="text-sm text-rose-400">Вы выбыли и спите до конца партии.</p>
          ) : !canActAtNight ? (
            <div className="pact-well rounded-2xl p-6 text-center space-y-2">
              <Moon className="w-8 h-8 mx-auto opacity-60" />
              <div className="font-bold text-sm">Вы мирно спите</div>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Дождитесь рассвета, пока активные роли делают свой выбор.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm font-semibold" style={{ color: "var(--accent)" }}>
                {myRoleCode === "DOCTOR"
                  ? "Выберите игрока для лечения (нельзя одного и того же дважды подряд):"
                  : myRoleCode === "COMMISSIONER"
                    ? "Выберите игрока для проверки на принадлежность к Мафии:"
                    : myRoleCode === "DON"
                      ? "Выберите цель выстрела (и проверки на Комиссара):"
                      : "Выберите жертву этой ночи:"}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {alivePlayers
                  .filter((p) =>
                    myRoleCode === "DOCTOR" ? true : p.id !== state.me.id
                  )
                  .map((p) => {
                    const blocked =
                      myRoleCode === "DOCTOR" &&
                      mafia.lastBlockedDoctorTargetId === p.id;
                    const selected = mafia.myNightTargetId === p.id;

                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={blocked}
                        onClick={() =>
                          onAction({ action: "mafia:night-action", targetPlayerId: p.id })
                        }
                        className={`p-4 rounded-2xl border flex items-center justify-between text-sm font-bold transition ${
                          selected ? "pact-btn-primary border-transparent" : "pact-well"
                        } ${blocked ? "opacity-40 cursor-not-allowed" : "cursor-pointer"}`}
                      >
                        <span>{p.nickname}</span>
                        <span className="text-xs">
                          {blocked ? "Лечили вчера" : selected ? "Выбрано" : "Выбрать"}
                        </span>
                      </button>
                    );
                  })}
              </div>
            </div>
          )}
        </section>
      )}

      {/* Finale */}
      {gs.phaseCode === "MAFIA_RESULT" && (
        <section className="pact-surface rounded-3xl p-6 text-center space-y-4">
          <h2 className="font-display text-2xl font-extrabold" style={{ color: "var(--accent)" }}>
            Партия завершена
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

      {/* Players Status List */}
      <section className="pact-surface rounded-3xl p-5 space-y-3">
        <h3 className="font-display text-sm font-bold">Жители города</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {state.players.map((p) => (
            <div
              key={p.id}
              className={`pact-well rounded-xl px-3 py-2.5 flex items-center justify-between text-xs font-bold ${
                !p.isAlive ? "opacity-45 line-through" : ""
              }`}
            >
              <span className="truncate">{p.nickname}</span>
              {!p.isAlive && <Skull className="w-3.5 h-3.5 text-rose-400 shrink-0" />}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
