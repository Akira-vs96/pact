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
  Smartphone,
  Volume2,
  VolumeX,
  Repeat,
  Pause,
  Play,
} from "lucide-react";
import type { RoomStatePayload } from "@/lib/types";
import { CountdownTimer } from "@/components/CountdownTimer";
import { getMafiaRoleImage, MAFIA_CARD_BACK_IMAGE } from "@/lib/mafiaRoleArt";
import {
  type MafiaTrackKey,
  type NarrationPlaybackState,
  pauseNarration,
  playCue,
  playMafiaTracks,
  resumeNarration,
  setNarratorRate,
  setNarratorVolume,
  startNightAmbience,
  stopAmbience,
  stopNarration,
  subscribeNarrationState,
  unlockAudioAndSpeech,
} from "@/lib/voiceNarrator";

interface MafiaGameProps {
  state: RoomStatePayload;
  tvMode?: boolean;
  onAction: (payload: Record<string, unknown>) => Promise<void>;
  onSwitchPassPlayer?: (playerId: string) => Promise<void>;
  onPlayAgain: () => Promise<void>;
  onCloseRoom: () => Promise<void>;
}

const NIGHT_ACTORS = new Set([
  "MAFIA",
  "DON",
  "COMMISSIONER",
  "DOCTOR",
  "MANIAC",
  "COURTESAN",
  "STRIPPER",
  "LAWYER",
]);

function buildPhaseSpeech(
  phaseCode: string,
  morningReport: string | null,
  winnerSummary: string | null
): string {
  if (phaseCode === "MAFIA_MEET") {
    return "Город засыпает, все закрывают глаза. Просыпается Мафия и знакомится друг с другом.";
  }
  if (phaseCode === "MAFIA_NIGHT") {
    return "Город засыпает, все закрывают глаза. Ночные роли делают свой выбор в телефонах. Просыпаются Куртизанка, Мафия, Комиссар и Доктор.";
  }
  if (phaseCode === "MAFIA_MORNING") {
    return `Город просыпается. ${morningReport ?? "Наступило утро."}`;
  }
  if (phaseCode === "MAFIA_DAY") {
    return "Наступает день. Обсудите события и выдвиньте подозреваемых на голосование.";
  }
  if (phaseCode === "MAFIA_VOTE") {
    return "Внимание, дневное голосование! Выберите игрока на выбывание в своих телефонах.";
  }
  if (phaseCode === "MAFIA_RESULT") {
    return `Игра завершена! ${winnerSummary ?? ""}`;
  }
  return "";
}

function buildPhaseTracks(
  phaseCode: string,
  roleCounts: Record<string, number>
): MafiaTrackKey[] {
  if (phaseCode === "MAFIA_MEET") {
    return ["meet_mafia"];
  }
  if (phaseCode === "MAFIA_NIGHT") {
    const tracks: MafiaTrackKey[] = ["night_start"];
    if ((roleCounts.COURTESAN ?? 0) > 0 || (roleCounts.STRIPPER ?? 0) > 0) {
      tracks.push("night_courtesan");
    }
    if ((roleCounts.MAFIA ?? 0) > 0) {
      tracks.push("night_mafia");
    }
    if ((roleCounts.DON ?? 0) > 0) {
      tracks.push("night_don");
    }
    if ((roleCounts.MANIAC ?? 0) > 0) {
      tracks.push("night_maniac");
    }
    if ((roleCounts.COMMISSIONER ?? 0) > 0) {
      tracks.push("night_commissar");
    }
    if ((roleCounts.DOCTOR ?? 0) > 0) {
      tracks.push("night_doctor");
    }
    if (tracks.length === 1) {
      tracks.push("night_mafia");
    }
    return tracks;
  }
  if (phaseCode === "MAFIA_MORNING") {
    return ["morning_wake"];
  }
  if (phaseCode === "MAFIA_DAY") {
    return ["day_discuss"];
  }
  if (phaseCode === "MAFIA_VOTE") {
    return ["day_vote"];
  }
  if (phaseCode === "MAFIA_RESULT") {
    return ["game_over"];
  }
  return [];
}

export function MafiaGame({
  state,
  tvMode = false,
  onAction,
  onSwitchPassPlayer,
  onPlayAgain,
  onCloseRoom,
}: MafiaGameProps) {
  const mafia = state.mafia;
  const gs = state.gameState;
  const me = state.actingPlayer;

  const isAutoHost = state.room.subModeCode === "MAFIA_AUTO_HOST";
  const isPassAndPlay = state.room.playModeCode === "PASS_AND_PLAY";
  const [peeking, setPeeking] = useState(false);
  const [morningCheckStep, setMorningCheckStep] = useState<"closed" | "select" | "confirm" | "reveal">("closed");
  const [morningCheckPlayerId, setMorningCheckPlayerId] = useState<string | null>(null);
  const [voiceEnabled, setVoiceEnabled] = useState(isAutoHost);
  const [speechRate, setSpeechRate] = useState(1.0);
  const [volume, setVolume] = useState(0.9);
  const [playbackState, setPlaybackState] = useState<NarrationPlaybackState>("idle");
  const [voteExpired, setVoteExpired] = useState(false);

  useEffect(() => {
    if (gs?.phaseCode !== "MAFIA_VOTE" || isPassAndPlay || !gs?.phaseEndsAt) {
      setVoteExpired(false);
      return;
    }
    const check = () => {
      setVoteExpired(Date.now() > new Date(gs.phaseEndsAt!).getTime());
    };
    check();
    const id = setInterval(check, 500);
    return () => clearInterval(id);
  }, [gs?.phaseCode, isPassAndPlay, gs?.phaseEndsAt]);

  useEffect(() => {
    return subscribeNarrationState(setPlaybackState);
  }, []);

  useEffect(() => {
    setPeeking(false);
  }, [me.id, gs?.phaseCode]);

  useEffect(() => {
    if (gs?.phaseCode !== "MAFIA_MORNING") {
      setMorningCheckStep("closed");
      setMorningCheckPlayerId(null);
    }
  }, [gs?.phaseCode]);

  const phaseSpeech = gs
    ? buildPhaseSpeech(gs.phaseCode, mafia?.morningReport ?? null, gs.winnerSummary)
    : "";
  const phaseTracks = gs ? buildPhaseTracks(gs.phaseCode, mafia?.roleCounts ?? {}) : [];

  // Voice & noir sound design on phase transition
  useEffect(() => {
    if (!gs?.phaseCode) return;

    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      if (gs.phaseCode === "MAFIA_NIGHT" || gs.phaseCode === "MAFIA_MORNING") {
        navigator.vibrate?.(120);
      }
    }

    if (voiceEnabled && isAutoHost) {
      if (gs.phaseCode === "MAFIA_NIGHT" || gs.phaseCode === "MAFIA_MEET") {
        playCue("night");
        startNightAmbience();
      } else if (gs.phaseCode === "MAFIA_MORNING") {
        stopAmbience();
        playCue("morning");
      } else if (gs.phaseCode === "MAFIA_RESULT") {
        stopAmbience();
        playCue("gong");
      } else {
        stopAmbience();
      }

      if (phaseTracks.length > 0) {
        playMafiaTracks(phaseTracks, {
          rate: speechRate,
          volume,
          fallbackText: phaseSpeech,
        });
      }
    } else {
      stopAmbience();
      stopNarration();
    }

    return () => {
      stopNarration();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gs?.phaseCode, gs?.roundNumber, voiceEnabled, isAutoHost]);

  useEffect(() => {
    return () => {
      stopNarration();
      stopAmbience();
    };
  }, []);

  if (!mafia || !gs) return null;

  const isHost = state.me.isHost;
  const alivePlayers = state.players.filter((p) => p.isAlive);
  const isNight = gs.phaseCode === "MAFIA_NIGHT" || gs.phaseCode === "MAFIA_MEET";
  const myRoleCode = mafia.myRole?.code ?? "CIVILIAN";
  const canActAtNight =
    me.isAlive && gs.phaseCode === "MAFIA_NIGHT" && NIGHT_ACTORS.has(myRoleCode);

  const isPublicMorningPass = isPassAndPlay && gs.phaseCode === "MAFIA_MORNING";
  const selectedMorningPlayer =
    alivePlayers.find((p) => p.id === morningCheckPlayerId) ?? null;
  const nominatedIds = new Set(mafia.nominations.map((n) => n.nomineeId));
  const voteCandidates =
    nominatedIds.size > 0
      ? alivePlayers.filter((p) => nominatedIds.has(p.id))
      : alivePlayers;

  const getNightPrompt = (roleCode: string): string => {
    if (roleCode === "DOCTOR") {
      return "Выберите игрока для лечения (нельзя одного и того же дважды подряд):";
    }
    if (roleCode === "COMMISSIONER") {
      return "Выберите игрока для проверки на принадлежность к Мафии:";
    }
    if (roleCode === "DON") {
      return "Выберите цель выстрела (и проверки на Комиссара):";
    }
    if (roleCode === "COURTESAN" || roleCode === "STRIPPER") {
      return "Выберите игрока, которого вы отвлечёте и заблокируете этой ночью:";
    }
    if (roleCode === "LAWYER") {
      return "Выберите игрока, которому вы оформите алиби (Комиссар увидит его мирным):";
    }
    return "Выберите жертву этой ночи:";
  };

  return (
    <div
      className={`space-y-5 rounded-3xl transition-colors duration-500 ${
        isNight ? "p-3 sm:p-5 bg-black/45 border border-white/10" : ""
      }`}
    >
      {/* Phase Bar + Auto-Host Voice Controls */}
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

        <div className="flex flex-wrap items-center gap-2">
          {isAutoHost && (
            <div className="flex flex-wrap items-center gap-1.5 pact-well px-2.5 py-1.5 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  const next = !voiceEnabled;
                  setVoiceEnabled(next);
                  if (!next) {
                    stopNarration();
                    stopAmbience();
                  } else {
                    unlockAudioAndSpeech();
                    if (isNight) startNightAmbience();
                    if (phaseTracks.length > 0) {
                      playMafiaTracks(phaseTracks, {
                        rate: speechRate,
                        volume,
                        fallbackText: phaseSpeech,
                      });
                    }
                  }
                }}
                className="min-h-[36px] px-2 inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer"
                title={voiceEnabled ? "Выключить озвучку" : "Включить озвучку"}
              >
                {voiceEnabled ? (
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                ) : (
                  <VolumeX className="w-4 h-4 text-rose-400" />
                )}
                <span className="hidden sm:inline">{voiceEnabled ? "Диктор ВКЛ" : "Без звука"}</span>
              </button>

              {voiceEnabled && playbackState !== "idle" && (
                <button
                  type="button"
                  onClick={() => {
                    if (playbackState === "playing") {
                      pauseNarration();
                    } else {
                      resumeNarration();
                    }
                  }}
                  className="w-9 h-9 rounded-lg flex items-center justify-center hover:opacity-80 cursor-pointer"
                  title={playbackState === "playing" ? "Пауза" : "Продолжить"}
                  aria-label={playbackState === "playing" ? "Пауза" : "Продолжить"}
                >
                  {playbackState === "playing" ? (
                    <Pause className="w-4 h-4" style={{ color: "var(--accent)" }} />
                  ) : (
                    <Play className="w-4 h-4" style={{ color: "var(--accent)" }} />
                  )}
                </button>
              )}

              <select
                value={speechRate}
                onChange={(e) => {
                  const nextRate = Number(e.target.value);
                  setSpeechRate(nextRate);
                  setNarratorRate(nextRate);
                }}
                className="min-h-[36px] bg-transparent text-xs font-bold focus:outline-none cursor-pointer"
                aria-label="Скорость речи диктора"
              >
                <option value={0.85}>0.85x</option>
                <option value={0.95}>0.95x</option>
                <option value={1.0}>1.0x</option>
                <option value={1.15}>1.15x</option>
              </select>

              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={volume}
                onChange={(e) => {
                  const nextVol = Number(e.target.value);
                  setVolume(nextVol);
                  setNarratorVolume(nextVol);
                }}
                className="w-14 sm:w-20 accent-[var(--accent)] cursor-pointer"
                aria-label="Громкость диктора"
                title={`Громкость: ${Math.round(volume * 100)}%`}
              />

              {voiceEnabled && phaseTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    unlockAudioAndSpeech();
                    playMafiaTracks(phaseTracks, {
                      rate: speechRate,
                      volume,
                      fallbackText: phaseSpeech,
                    });
                  }}
                  className="w-9 h-9 rounded-lg flex items-center justify-center hover:opacity-80 cursor-pointer"
                  title="Повторить фразу ведущего"
                  aria-label="Повторить фразу ведущего"
                >
                  <Repeat className="w-4 h-4" style={{ color: "var(--accent)" }} />
                </button>
              )}
            </div>
          )}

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

      {/* Hold-to-Peek Secret Role Card (hidden on TV Main Screen and public PASS_AND_PLAY Morning) */}
      {!tvMode && !isPublicMorningPass && (
        <section className="pact-surface rounded-3xl p-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-4 min-w-0">
              <div className="w-20 sm:w-24 aspect-[2/3] rounded-2xl overflow-hidden border border-white/15 shadow-lg shrink-0 bg-black/40">
                <img
                  src={peeking ? getMafiaRoleImage(mafia.myRole?.code) : MAFIA_CARD_BACK_IMAGE}
                  alt={peeking ? (mafia.myRole?.title ?? "Карта роли") : "Рубашка карты"}
                  className="w-full h-full object-cover transition-all duration-300"
                />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold" style={{ color: "var(--text-muted)" }}>
                  Ваша тайная роль (нажмите, чтобы подсмотреть)
                </div>
                {peeking && mafia.myRole ? (
                  <div className="mt-2 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-display text-xl font-extrabold" style={{ color: "var(--accent)" }}>
                        {mafia.myRole.title}
                      </span>
                      {mafia.myRole.isAdult && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300">
                          18+
                        </span>
                      )}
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
                    {isPassAndPlay && mafia.myNightActionResult && (
                      <div className="mt-3 rounded-xl px-3.5 py-2.5 text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-2">
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                        <span>Ночное уведомление: {mafia.myNightActionResult}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="font-display text-lg font-bold mt-1 opacity-60">
                    ••••••••••••
                  </div>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setPeeking((v) => !v)}
              className="pact-well px-4 py-3 rounded-2xl text-xs font-bold inline-flex items-center gap-2 shrink-0 select-none cursor-pointer"
            >
              {peeking ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              <span>{peeking ? "Скрыть" : "Показать"}</span>
            </button>
          </div>

          {!isPassAndPlay && mafia.myNightActionResult && (
            <div className="mt-3 rounded-xl px-3.5 py-2.5 text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Ночное уведомление: {mafia.myNightActionResult}</span>
            </div>
          )}
        </section>
      )}

      {/* PASS_AND_PLAY Morning Privacy Gate */}
      {!tvMode && isPublicMorningPass && (
        <section className="pact-surface rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-bold">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Личные итоги ночи скрыты</span>
            </div>
            <p className="text-xs" style={{ color: "var(--text-muted)" }}>
              На общем экране показана только публичная сводка. Комиссар, Дон и другие игроки могут проверить свои уведомления приватно.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setMorningCheckStep("select")}
            className="pact-btn-primary px-4 py-3 rounded-2xl text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Eye className="w-4 h-4" />
            <span>Проверить личные итоги ночи</span>
          </button>
        </section>
      )}

      {/* Private Morning Check Modal for PASS_AND_PLAY */}
      {isPublicMorningPass && morningCheckStep !== "closed" && (
        <div className="fixed inset-0 z-40 bg-black/95 backdrop-blur-md flex items-center justify-center p-6">
          <div className="pact-surface rounded-3xl p-7 max-w-md w-full text-center space-y-5">
            {morningCheckStep === "select" && (
              <>
                <Smartphone className="w-10 h-10 mx-auto" style={{ color: "var(--accent)" }} />
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                    Личные итоги ночи
                  </div>
                  <h2 className="font-display text-xl font-extrabold mt-1">
                    Выберите игрока, которому передаёте телефон
                  </h2>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {alivePlayers.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setMorningCheckPlayerId(p.id);
                        setMorningCheckStep("confirm");
                        void onSwitchPassPlayer?.(p.id);
                      }}
                      className="pact-well px-3 py-3 rounded-2xl text-sm font-bold cursor-pointer hover:opacity-90"
                    >
                      {p.nickname}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMorningCheckStep("closed");
                    setMorningCheckPlayerId(null);
                  }}
                  className="pact-well w-full py-3 rounded-2xl text-xs font-bold cursor-pointer"
                >
                  Закрыть
                </button>
              </>
            )}

            {morningCheckStep === "confirm" && selectedMorningPlayer && (
              <>
                <Smartphone className="w-10 h-10 mx-auto" style={{ color: "var(--accent)" }} />
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                    Защита экрана
                  </div>
                  <h2 className="font-display text-2xl font-extrabold mt-1">
                    Передайте телефон игроку {selectedMorningPlayer.nickname}
                  </h2>
                </div>
                <p className="text-sm" style={{ color: "var(--text-muted)" }}>
                  Убедитесь, что никто не подсматривает, прежде чем открыть личные итоги.
                </p>
                <button
                  type="button"
                  disabled={state.actingPlayer.id !== selectedMorningPlayer.id}
                  onClick={() => setMorningCheckStep("reveal")}
                  className="pact-btn-primary w-full py-4 rounded-2xl font-bold text-sm cursor-pointer disabled:opacity-50"
                >
                  {state.actingPlayer.id === selectedMorningPlayer.id
                    ? `Я ${selectedMorningPlayer.nickname} — показать личные итоги`
                    : "Переключаем профиль..."}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMorningCheckStep("select");
                    setMorningCheckPlayerId(null);
                  }}
                  className="pact-well w-full py-3 rounded-2xl text-xs font-bold cursor-pointer"
                >
                  Выбрать другого игрока
                </button>
              </>
            )}

            {morningCheckStep === "reveal" && (
              <>
                <img
                  src={getMafiaRoleImage(mafia.myRole?.code)}
                  alt={mafia.myRole?.title ?? "Роль"}
                  className="w-28 aspect-[2/3] mx-auto rounded-2xl object-cover border border-white/15 shadow-lg"
                />
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--text-muted)" }}>
                    Игрок: {state.actingPlayer.nickname}
                  </div>
                  <h2 className="font-display text-xl font-extrabold mt-1" style={{ color: "var(--accent)" }}>
                    {mafia.myRole?.title ?? "Роль"}
                  </h2>
                </div>
                {mafia.myNightActionResult ? (
                  <div className="rounded-2xl px-4 py-3.5 text-sm font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    {mafia.myNightActionResult}
                  </div>
                ) : (
                  <div className="pact-well rounded-2xl px-4 py-3.5 text-sm" style={{ color: "var(--text-muted)" }}>
                    Личных уведомлений за эту ночь нет.
                  </div>
                )}
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMorningCheckStep("select");
                      setMorningCheckPlayerId(null);
                    }}
                    className="pact-btn-primary w-full py-3.5 rounded-2xl text-sm font-bold cursor-pointer"
                  >
                    Скрыть и передать другому
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMorningCheckStep("closed");
                      setMorningCheckPlayerId(null);
                    }}
                    className="pact-well w-full py-3 rounded-2xl text-xs font-bold cursor-pointer"
                  >
                    Закрыть
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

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
            {!tvMode && mafia.myRole?.team === "MAFIA"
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
          {tvMode ? (
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Выдвинуто кандидатов: {mafia.nominations.length}. Игроки обсуждают и выдвигают подозреваемых со своих телефонов.
            </p>
          ) : !me.isAlive ? (
            <p className="text-sm text-rose-400">Вы выбыли и наблюдаете за игрой.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {alivePlayers
                .filter((p) => p.id !== me.id)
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

          {tvMode ? (
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Идёт тайное голосование на телефонах...
            </p>
          ) : !me.isAlive ? (
            <p className="text-sm text-rose-400">Мёртвые игроки не голосуют.</p>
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
                {voteCandidates.map((p) => {
                  const selected = mafia.myVoteTargetId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      disabled={voteExpired}
                      onClick={() => onAction({ action: "mafia:vote", targetPlayerId: p.id })}
                      className={`p-4 rounded-2xl border flex items-center justify-between text-sm font-bold ${
                        selected ? "pact-btn-primary border-transparent" : "pact-well"
                      } ${voteExpired ? "opacity-50 cursor-not-allowed" : "cursor-pointer"}`}
                    >
                      <span>
                        {p.nickname}
                        {!isPassAndPlay && p.connectionStatus !== "online" && (
                          <span className="ml-1.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-500/25 text-slate-300">
                            {p.connectionStatus === "reconnecting" ? "Переподкл." : "Оффлайн"}
                          </span>
                        )}
                      </span>
                      {selected && <span className="text-xs">Ваш голос</span>}
                    </button>
                  );
                })}
              </div>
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

          {tvMode ? (
            <div className="pact-well rounded-2xl p-6 text-center space-y-2">
              <Moon className="w-8 h-8 mx-auto text-rose-400" />
              <div className="font-bold text-sm">Город спит</div>
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                Активные роли делают выбор на своих телефонах.
              </p>
            </div>
          ) : !me.isAlive ? (
            <p className="text-sm text-rose-400">Вы выбыли и спите до конца партии.</p>
          ) : !canActAtNight && isPassAndPlay ? (
            <div className="pact-well rounded-2xl p-6 text-center space-y-4">
              <Moon className="w-8 h-8 mx-auto opacity-60" />
              <div className="space-y-1">
                <div className="font-bold text-sm">
                  Вы мирный житель и спите этой ночью
                </div>
                <p className="text-xs" style={{ color: "var(--text-muted)" }}>
                  Подтвердите сон и передайте телефон следующему игроку, чтобы не раскрывать роли за столом.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void onAction({ action: "mafia:night-sleep" })}
                className="pact-btn-primary px-5 py-3.5 rounded-2xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <span>Подтвердить сон / Передать дальше</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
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
                {getNightPrompt(myRoleCode)}
              </p>

              {mafia.mafiaAllyTargets.length > 0 && (
                <div className="rounded-2xl p-3 bg-rose-500/10 border border-rose-500/25 space-y-1">
                  <div className="text-[11px] font-bold uppercase tracking-wide text-rose-300">
                    Выбор напарников по мафии
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {mafia.mafiaAllyTargets.map((t) => (
                      <span
                        key={t.actorId}
                        className="text-xs px-2.5 py-1 rounded-lg bg-black/30 text-rose-200 font-semibold"
                      >
                        {t.actorNickname} → {t.targetNickname}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {alivePlayers
                  .filter((p) => (myRoleCode === "DOCTOR" || myRoleCode === "LAWYER" ? true : p.id !== me.id))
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
                        onClick={() => {
                          if (voiceEnabled && isAutoHost) playCue("heartbeat");
                          void onAction({ action: "mafia:night-action", targetPlayerId: p.id });
                        }}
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
