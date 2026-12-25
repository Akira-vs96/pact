"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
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
  LayoutGrid,
  List,
  ArrowRight,
  Mic,
  MessageSquare,
  X,
  Briefcase,
  HeartPulse,
  Dna,
  Brain,
  Palette,
  Backpack,
  FileText,
  Home,
} from "lucide-react";
import type { BunkerCardView, RoomStatePayload } from "@/lib/types";
import { CountdownTimer } from "@/components/CountdownTimer";
import { BUNKER_BOARD_IMAGES, getBunkerCategoryImage } from "@/lib/bunkerCardArt";
import {
  ActionCallout,
  VoteStatusBanner,
  type ActionCalloutPayload,
} from "@/components/ActionCallout";
import { triggerTurnFeedback } from "@/lib/turnAlerts";

interface BunkerGameProps {
  state: RoomStatePayload;
  tvMode?: boolean;
  overlaySuppressed?: boolean;
  onAction: (payload: Record<string, unknown>) => Promise<void>;
  onPlayAgain: () => Promise<void>;
  onCloseRoom: () => Promise<void>;
}

type BunkerTab = "cards" | "table" | "bunker";
type CardsLayout = "grid" | "list";

const BUNKER_PHASES = [
  { code: "BUNKER_CATASTROPHE", label: "Катастрофа" },
  { code: "BUNKER_REVEAL", label: "Вскрытие и речь" },
  { code: "BUNKER_DISCUSS", label: "Обсуждение" },
  { code: "BUNKER_VOTE", label: "Голосование" },
  { code: "BUNKER_RESULT", label: "Финал" },
];

const CATEGORY_SHORT_LABEL: Record<string, string> = {
  PROFESSION: "Профессия",
  BIOLOGY: "Биология",
  HEALTH: "Здоровье",
  PHOBIA: "Фобия",
  HOBBY: "Хобби",
  LUGGAGE: "Багаж",
  FACT: "Факт",
  SPECIAL_ACTION: "Особая",
};

const CATEGORY_DOT_COLOR: Record<string, string> = {
  PROFESSION: "#E5A93B",
  BIOLOGY: "#60A5FA",
  HEALTH: "#34D399",
  PHOBIA: "#F87171",
  HOBBY: "#C084FC",
  LUGGAGE: "#FB923C",
  FACT: "#94A3B8",
  SPECIAL_ACTION: "#E5A93B",
};

function CategoryIcon({ code, className = "w-3.5 h-3.5" }: { code: string; className?: string }) {
  switch (code) {
    case "PROFESSION":
      return <Briefcase className={className} />;
    case "BIOLOGY":
      return <Dna className={className} />;
    case "HEALTH":
      return <HeartPulse className={className} />;
    case "PHOBIA":
      return <Brain className={className} />;
    case "HOBBY":
      return <Palette className={className} />;
    case "LUGGAGE":
      return <Backpack className={className} />;
    case "SPECIAL_ACTION":
      return <Sparkles className={className} />;
    default:
      return <FileText className={className} />;
  }
}

export function BunkerGame({
  state,
  tvMode = false,
  overlaySuppressed = false,
  onAction,
  onPlayAgain,
  onCloseRoom,
}: BunkerGameProps) {
  const bunker = state.bunker;
  const gs = state.gameState;
  const me = state.actingPlayer;

  const [activeTab, setActiveTab] = useState<BunkerTab>(tvMode ? "table" : "cards");
  const [cardsLayout, setCardsLayout] = useState<CardsLayout>("grid");
  const [selectedCard, setSelectedCard] = useState<BunkerCardView | null>(null);
  const [specialTargetId, setSpecialTargetId] = useState<string>("");
  const [eventsExpanded, setEventsExpanded] = useState(false);
  const [voteExpired, setVoteExpired] = useState(false);
  const [seenEventId, setSeenEventId] = useState<string | null>(null);
  const [callout, setCallout] = useState<ActionCalloutPayload | null>(null);

  const cardsSectionRef = useRef<HTMLDivElement | null>(null);
  const voteSectionRef = useRef<HTMLDivElement | null>(null);
  const prevTurnKeyRef = useRef<string>("");
  const prevVoteKeyRef = useRef<string>("");
  const prevEventIdRef = useRef<string | null>(null);
  const prevSummaryRef = useRef<string | null>(null);

  const isPassAndPlay = state.room.playModeCode === "PASS_AND_PLAY";
  const isVotingPhase =
    gs?.phaseCode === "BUNKER_VOTE" || gs?.phaseCode === "BUNKER_TIEBREAK";
  const phaseCode = gs?.phaseCode ?? "";
  const roundNumber = gs?.roundNumber ?? 1;
  const isMyTurn = Boolean(gs && gs.activePlayerId === me.id);
  const latestEventId = bunker?.events[0]?.id ?? null;
  const hasUnreadEvent = Boolean(latestEventId && latestEventId !== seenEventId && activeTab !== "bunker");

  const dismissCallout = useCallback(() => setCallout(null), []);

  // Keep mobile tab valid when toggling TV mode
  useEffect(() => {
    if (tvMode && activeTab === "cards") {
      setActiveTab("table");
    }
  }, [tvMode, activeTab]);

  // Mark latest hardcore event seen when user visits "Бункер" tab
  useEffect(() => {
    if (activeTab === "bunker" && latestEventId) {
      setSeenEventId(latestEventId);
    }
  }, [activeTab, latestEventId]);

  // Vote expiration check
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

  // Signal: My turn to reveal a card -> auto-switch to "Мои карты"
  useEffect(() => {
    if (!gs || tvMode || !me.isAlive) return;
    if (phaseCode === "BUNKER_REVEAL" && isMyTurn) {
      const key = `${phaseCode}:${roundNumber}:${me.id}`;
      if (prevTurnKeyRef.current !== key) {
        prevTurnKeyRef.current = key;
        setActiveTab("cards");
        setCallout({
          id: `turn-${key}`,
          tone: "turn",
          title: "Ваша очередь! Выберите и вскройте 1 карту",
          subtitle:
            roundNumber === 1
              ? "Обязательно: Профессия"
              : "Нажмите на любую закрытую характеристику ниже.",
          actionLabel: "К картам",
          onAction: () => {
            setActiveTab("cards");
            cardsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          },
        });
        if (!overlaySuppressed) {
          triggerTurnFeedback({ tone: "ping", pattern: [80, 40, 80] });
        }
      }
    }
  }, [gs, tvMode, me.isAlive, me.id, phaseCode, roundNumber, isMyTurn, overlaySuppressed]);

  // Signal: Voting / Tiebreak -> auto-switch to "Стол"
  useEffect(() => {
    if (!gs || !isVotingPhase) return;
    const key = `${phaseCode}:${roundNumber}:${me.id}`;
    if (prevVoteKeyRef.current !== key) {
      prevVoteKeyRef.current = key;
      setActiveTab("table");
      if (!tvMode && me.isAlive) {
        const isTie = phaseCode === "BUNKER_TIEBREAK";
        setCallout({
          id: `vote-${key}`,
          tone: "vote",
          title: isTie ? "Ничья! Пора переголосовать" : "Пора голосовать! Выберите лишнего",
          subtitle: isTie
            ? "Выберите одного из спорных кандидатов."
            : "Отдайте тайный голос против одного из игроков.",
          actionLabel: "Голосовать",
          onAction: () => {
            setActiveTab("table");
            voteSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
          },
        });
        if (!overlaySuppressed) {
          triggerTurnFeedback({ tone: "vote", pattern: [100, 50, 100] });
        }
      }
    }
  }, [gs, isVotingPhase, phaseCode, roundNumber, me.id, me.isAlive, tvMode, overlaySuppressed]);

  // Signal: New Hardcore Event -> sticky overlay with "Понятно" (no impactNote!)
  useEffect(() => {
    if (!bunker) return;
    const ev = bunker.events[0] ?? null;
    if (!ev) {
      prevEventIdRef.current = null;
      return;
    }
    if (prevEventIdRef.current === null) {
      // Initial event on load — show overlay only on round 1 catastrophe start if user hasn't seen it
      prevEventIdRef.current = ev.id;
      return;
    }
    if (ev.id !== prevEventIdRef.current) {
      prevEventIdRef.current = ev.id;
      setCallout({
        id: `event-${ev.id}`,
        tone: "event",
        title: `Новое ЧП (Раунд ${ev.roundNumber}): ${ev.title}`,
        subtitle: ev.description,
        actionLabel: "Понятно",
        sticky: true,
        onAction: () => {
          setSeenEventId(ev.id);
        },
      });
      if (!overlaySuppressed) {
        triggerTurnFeedback({ tone: "gong", pattern: [120, 60, 120] });
      }
    }
  }, [bunker, overlaySuppressed]);

  // Signal: Elimination summary -> sticky overlay with "Понятно"
  useEffect(() => {
    if (!bunker || !gs || gs.phaseCode === "BUNKER_RESULT") return;
    const summary = bunker.lastEliminatedNickname;
    if (!summary) {
      prevSummaryRef.current = null;
      return;
    }
    if (prevSummaryRef.current === null) {
      prevSummaryRef.current = summary;
      return;
    }
    if (summary !== prevSummaryRef.current) {
      prevSummaryRef.current = summary;
      const isElimination =
        summary.startsWith("Изгнан:") || summary.startsWith("Повторная ничья");
      if (isElimination) {
        setCallout({
          id: `elim-${Date.now()}`,
          tone: "info",
          title: "Итог голосования",
          subtitle: summary,
          actionLabel: "Понятно",
          sticky: true,
        });
        if (!overlaySuppressed) {
          triggerTurnFeedback({ tone: "ping", pattern: [90, 40, 90] });
        }
      }
    }
  }, [bunker, gs, overlaySuppressed]);

  // Reset modal selection when switching acting player in Pass & Play
  useEffect(() => {
    setSelectedCard(null);
    setSpecialTargetId("");
  }, [me.id]);

  if (!bunker || !gs) return null;

  const isHost = state.me.isHost;
  const activePlayer = state.players.find((p) => p.id === gs.activePlayerId);
  const alivePlayers = state.players.filter((p) => p.isAlive);
  const latestEvent = bunker.events[0] ?? null;
  const olderEvents = bunker.events.slice(1);
  const matrixCategories = bunker.categories.filter((c) => c.code !== "SPECIAL_ACTION");
  const myHiddenCharacteristicsCount = bunker.myCards.filter(
    (c) => c.categoryCode !== "SPECIAL_ACTION" && !c.isRevealed
  ).length;
  const hasVoted = bunker.votedPlayerIds.includes(me.id);
  const canRevealNow = me.isAlive && gs.phaseCode === "BUNKER_REVEAL" && isMyTurn;
  const canFinishSpeech =
    gs.phaseCode === "BUNKER_SPEECH" && (isHost || isMyTurn);
  const currentReveal = bunker.currentReveal;
  const noTimerMode = state.room.roundTimerSec === 0;

  const canRevealCard = (card: BunkerCardView) =>
    me.isAlive &&
    gs.phaseCode === "BUNKER_REVEAL" &&
    isMyTurn &&
    !card.isRevealed &&
    card.categoryCode !== "SPECIAL_ACTION" &&
    (gs.roundNumber > 1 || card.isMandatoryFirstRound);

  const canUseSpecialCard = (card: BunkerCardView) =>
    me.isAlive &&
    card.categoryCode === "SPECIAL_ACTION" &&
    !card.isUsed &&
    gs.phaseCode !== "BUNKER_RESULT";

  const needsTarget = (effect: string | null) =>
    effect !== "CHANGE_CATASTROPHE" && effect !== "TRIGGER_EVENT";

  const handleRevealSelected = async (card: BunkerCardView) => {
    await onAction({ action: "bunker:reveal-card", playerCardId: card.id });
    setSelectedCard(null);
    setSpecialTargetId("");
  };

  const handleUseSpecial = async (card: BunkerCardView) => {
    await onAction({
      action: "bunker:use-special",
      playerCardId: card.id,
      targetPlayerId: specialTargetId || undefined,
    });
    setSelectedCard(null);
    setSpecialTargetId("");
  };

  const getCardStatusBadge = (card: BunkerCardView): { label: string; cls: string } | null => {
    const isSpecial = card.categoryCode === "SPECIAL_ACTION";
    if (isSpecial) {
      return card.isUsed ? { label: "Исп.", cls: "pact-well opacity-75" } : null;
    }
    if (card.isRevealed) {
      return { label: "✓ Вскрыта", cls: "pact-tone-badge-emerald" };
    }
    return null;
  };

  const getCardModalStatusLabel = (card: BunkerCardView): { label: string; cls: string } => {
    const badge = getCardStatusBadge(card);
    if (badge) return badge;
    if (card.categoryCode === "SPECIAL_ACTION") {
      return { label: "Особая карта", cls: "pact-tone-badge-amber" };
    }
    if (gs.roundNumber === 1 && card.isMandatoryFirstRound) {
      return { label: "Обязательно в 1-м раунде", cls: "pact-tone-badge-amber" };
    }
    return { label: "Закрыта", cls: "pact-well opacity-85" };
  };

  const renderPhaseLabelShort = () => {
    if (gs.phaseCode === "BUNKER_CATASTROPHE") return "Катастрофа";
    if (gs.phaseCode === "BUNKER_REVEAL") return isMyTurn && !tvMode ? "Ваш ход!" : "Вскрытие";
    if (gs.phaseCode === "BUNKER_SPEECH") return isMyTurn && !tvMode ? "Ваша речь!" : "Выступление";
    if (gs.phaseCode === "BUNKER_DISCUSS") return "Обсуждение";
    if (gs.phaseCode === "BUNKER_VOTE") return "Голосование";
    if (gs.phaseCode === "BUNKER_TIEBREAK") return "Переголосование";
    return "Финал";
  };

  const renderCardsSection = () => (
    <section ref={cardsSectionRef} className="pact-surface rounded-2xl sm:rounded-3xl p-3 sm:p-5 space-y-2.5 sm:space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h3 className="font-display text-sm sm:text-base font-bold whitespace-nowrap">
            Ваши карты
            <span className="hidden sm:inline"> ({me.nickname})</span>
          </h3>
          {!me.isAlive && (
            <span className="text-[11px] font-bold text-rose-500 inline-flex items-center gap-1 shrink-0">
              <Skull className="w-3.5 h-3.5" /> Изгнан
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 pact-well p-0.5 rounded-xl shrink-0">
          <button
            type="button"
            onClick={() => setCardsLayout("grid")}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
              cardsLayout === "grid" ? "pact-btn-primary" : "opacity-75"
            }`}
            aria-label="Сетка"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Сетка</span>
          </button>
          <button
            type="button"
            onClick={() => setCardsLayout("list")}
            className={`px-2 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer ${
              cardsLayout === "list" ? "pact-btn-primary" : "opacity-75"
            }`}
            aria-label="Список"
          >
            <List className="w-3.5 h-3.5" />
            <span>Список</span>
          </button>
        </div>
      </div>

      {canRevealNow && (
        <div className="pact-tone-warning rounded-xl px-3 py-2 text-xs font-bold flex items-center gap-2 border">
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>
            {gs.roundNumber === 1
              ? "Ваша очередь! Нажмите на карту «Профессия» и вскройте её."
              : "Ваша очередь! Нажмите на любую закрытую карту и вскройте её."}
          </span>
        </div>
      )}

      {/* Grid View: 2x4 compact on mobile so all 8 cards fit on 1 screen without scrolling */}
      {cardsLayout === "grid" ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-3 items-stretch">
          {bunker.myCards.map((card) => {
            const isSpecial = card.categoryCode === "SPECIAL_ACTION";
            const revealable = canRevealCard(card);
            const usable = canUseSpecialCard(card);
            const badge = getCardStatusBadge(card);
            const dotColor = CATEGORY_DOT_COLOR[card.categoryCode] ?? "#E5A93B";
            const isMandatoryFirst =
              !card.isRevealed && gs.roundNumber === 1 && card.isMandatoryFirstRound;

            return (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  setSelectedCard(card);
                  setSpecialTargetId("");
                }}
                className={`text-left rounded-2xl p-2.5 sm:p-3.5 border flex flex-col justify-start items-start gap-1.5 sm:gap-2 h-full transition cursor-pointer min-w-0 ${
                  card.isRevealed && !isSpecial ? "pact-well" : "pact-surface"
                } ${
                  isSpecial
                    ? "border-2 border-[#E5A93B]"
                    : revealable
                      ? "border-2 border-[var(--accent)] shadow-md"
                      : ""
                } ${card.isUsed ? "opacity-65" : "active:scale-[0.98]"}`}
                style={
                  isSpecial && !card.isUsed
                    ? { backgroundColor: "rgba(229, 169, 59, 0.08)" }
                    : undefined
                }
              >
                {/* Compact top row: full category label (no truncation) + status only when revealed/used */}
                <div className="flex items-center justify-between gap-1 min-w-0 w-full">
                  <span
                    className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide whitespace-nowrap"
                    style={{ color: dotColor }}
                  >
                    <CategoryIcon code={card.categoryCode} className="w-3 h-3 shrink-0" />
                    <span>
                      {CATEGORY_SHORT_LABEL[card.categoryCode] ?? card.categoryLabel}
                    </span>
                  </span>
                  {badge ? (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[9px] font-extrabold shrink-0 whitespace-nowrap ${badge.cls}`}
                    >
                      {badge.label}
                    </span>
                  ) : isMandatoryFirst ? (
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        revealable ? "animate-ping" : ""
                      }`}
                      style={{ backgroundColor: "var(--accent)" }}
                      title="Обязательно в 1-м раунде"
                      aria-label="Обязательно в 1-м раунде"
                    />
                  ) : null}
                </div>

                {/* Desktop optional art thumbnail (hidden on mobile < md to keep 2x4 on 1 screen!) */}
                <div className="hidden md:block h-20 w-full rounded-xl overflow-hidden relative border border-white/10 bg-black/40">
                  <img
                    src={getBunkerCategoryImage(card.categoryCode)}
                    alt={card.categoryLabel}
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="space-y-0.5 min-w-0 w-full">
                  <div className="font-bold text-xs sm:text-sm leading-tight line-clamp-2">
                    {card.title}
                  </div>
                  <p
                    className="text-[11px] leading-snug line-clamp-2"
                    style={{ color: "var(--text-muted)" }}
                  >
                    {card.detail}
                  </p>
                </div>

                {revealable ? (
                  <div
                    className="mt-auto pt-1.5 text-[10px] font-extrabold w-full"
                    style={{ color: "var(--accent)" }}
                  >
                    {isMandatoryFirst ? "Обязательно • Вскрыть →" : "Вскрыть →"}
                  </div>
                ) : isMandatoryFirst ? (
                  <div
                    className="mt-auto pt-1.5 text-[10px] font-bold w-full opacity-90"
                    style={{ color: "var(--accent)" }}
                  >
                    Обязательно в 1-м раунде
                  </div>
                ) : usable ? (
                  <div
                    className="mt-auto pt-1.5 text-[10px] font-extrabold w-full"
                    style={{ color: "var(--accent)" }}
                  >
                    Применить →
                  </div>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : (
        <div className="space-y-2">
          {bunker.myCards.map((card) => {
            const isSpecial = card.categoryCode === "SPECIAL_ACTION";
            const revealable = canRevealCard(card);
            const badge = getCardStatusBadge(card);
            const dotColor = CATEGORY_DOT_COLOR[card.categoryCode] ?? "#E5A93B";

            return (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  setSelectedCard(card);
                  setSpecialTargetId("");
                }}
                className={`w-full text-left rounded-2xl p-3 border flex items-center gap-3 transition cursor-pointer ${
                  card.isRevealed && !isSpecial ? "pact-well" : "pact-surface"
                } ${
                  isSpecial
                    ? "border-2 border-[#E5A93B]"
                    : revealable
                      ? "border-2 border-[var(--accent)]"
                      : ""
                } ${card.isUsed ? "opacity-65" : ""}`}
              >
                <div
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0 pact-well"
                  style={{ color: dotColor }}
                >
                  <CategoryIcon code={card.categoryCode} className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-[10px] font-bold uppercase tracking-wide whitespace-nowrap"
                      style={{ color: dotColor }}
                    >
                      {card.categoryLabel}
                    </span>
                    {badge ? (
                      <span
                        className={`px-1.5 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    ) : !card.isRevealed && gs.roundNumber === 1 && card.isMandatoryFirstRound ? (
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: "var(--accent)" }}
                        title="Обязательно в 1-м раунде"
                      />
                    ) : null}
                  </div>
                  <div className="font-bold text-sm truncate mt-0.5">{card.title}</div>
                  <div className="text-xs line-clamp-1" style={{ color: "var(--text-muted)" }}>
                    {card.detail}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );

  const renderTableSection = () => (
    <div className="space-y-4">
      {/* Voting / Tiebreak Block */}
      {(gs.phaseCode === "BUNKER_VOTE" || gs.phaseCode === "BUNKER_TIEBREAK") && (
        <section ref={voteSectionRef} className="pact-surface rounded-3xl p-4 sm:p-5 space-y-3.5 border-2 border-rose-500/40">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Vote className="w-5 h-5 text-rose-500 shrink-0" />
              <h3 className="font-display text-sm sm:text-lg font-bold">
                {gs.phaseCode === "BUNKER_TIEBREAK"
                  ? "Переголосование (ничья!)"
                  : "Тайное голосование"}
              </h3>
            </div>
            {(tvMode || !me.isAlive) && (
              <span className="text-xs font-bold pact-well px-2.5 py-1 rounded-lg shrink-0">
                {bunker.votedPlayerIds.length}/{alivePlayers.length}
              </span>
            )}
          </div>

          {!tvMode && me.isAlive && (
            <VoteStatusBanner
              hasVoted={hasVoted}
              votedCount={bunker.votedPlayerIds.length}
              totalCount={alivePlayers.length}
              endsAt={gs.phaseEndsAt}
              hideTimer={isPassAndPlay}
            />
          )}

          {tvMode ? (
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Игроки голосуют со своих телефонов...
            </p>
          ) : !me.isAlive ? (
            <p className="text-sm" style={{ color: "var(--text-muted)" }}>
              Вы изгнаны и наблюдаете за голосованием.
            </p>
          ) : (
            <div className="space-y-2.5">
              {!isPassAndPlay && voteExpired && (
                <p className="text-xs font-semibold text-rose-500">
                  Время голосования вышло — подводим итоги...
                </p>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                        className={`p-3.5 sm:p-4 rounded-2xl border text-left font-bold flex items-center justify-between transition ${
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

      {/* Summary Matrix Table (Players × Categories) */}
      <section className="pact-surface rounded-3xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Table2 className="w-5 h-5" style={{ color: "var(--accent)" }} />
          <h3 className="font-display text-sm sm:text-base font-bold">Сводная таблица стола</h3>
        </div>

        <div className="overflow-x-auto rounded-2xl border" style={{ borderColor: "var(--border-subtle)" }}>
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="pact-well">
                <th className="p-2.5 sm:p-3 font-bold sticky left-0 z-10 pact-well min-w-[110px] sm:min-w-[130px]">
                  Игрок
                </th>
                {matrixCategories.map((cat) => (
                  <th key={cat.code} className="p-2.5 sm:p-3 font-bold whitespace-nowrap min-w-[120px] sm:min-w-[130px]">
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
                    <td className="p-2.5 sm:p-3 font-bold sticky left-0 z-10 pact-surface whitespace-nowrap">
                      <div className="flex items-center gap-1.5 sm:gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: p.avatarColor }}
                        />
                        <span className={!p.isAlive ? "line-through" : ""}>{p.nickname}</span>
                        {!isPassAndPlay && p.connectionStatus !== "online" && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-500/25">
                            {p.connectionStatus === "reconnecting" ? "Переподкл." : "Оффлайн"}
                          </span>
                        )}
                      </div>
                    </td>
                    {matrixCategories.map((cat) => {
                      const card = byCat.get(cat.code);
                      return (
                        <td key={cat.code} className="p-2.5 sm:p-3 align-top" title={card?.detail}>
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
    </div>
  );

  const renderBunkerDossierSection = () => (
    <div className="space-y-4">
      {/* Hardcore Round Event Highlight (NO impactNote hint!) */}
      {latestEvent && (
        <section className="pact-surface rounded-3xl p-4 sm:p-5 border-2 space-y-3" style={{ borderColor: "var(--accent)" }}>
          <div className="h-24 sm:h-32 w-full rounded-2xl overflow-hidden relative border border-white/10">
            <img
              src={BUNKER_BOARD_IMAGES.EVENT}
              alt="Событие в бункере"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
            <div className="absolute bottom-2.5 left-3 right-3 flex flex-wrap items-center justify-between gap-2 text-white">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-300">
                <Zap className="w-4 h-4 shrink-0" />
                <span>ЧП в бункере • Раунд {latestEvent.roundNumber}</span>
                {latestEvent.isAdult && (
                  <span className="px-1.5 py-0.5 rounded bg-rose-500/30 text-rose-200 text-[10px]">
                    18+
                  </span>
                )}
              </div>
              {olderEvents.length > 0 && (
                <button
                  type="button"
                  onClick={() => setEventsExpanded((v) => !v)}
                  className="text-xs font-semibold inline-flex items-center gap-1 opacity-90 hover:opacity-100 cursor-pointer text-white"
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

          {eventsExpanded && olderEvents.length > 0 && (
            <div className="pt-2 border-t space-y-2" style={{ borderColor: "var(--border-subtle)" }}>
              {olderEvents.map((ev) => (
                <div key={ev.id} className="pact-well rounded-xl p-3 text-xs space-y-0.5">
                  <div className="font-bold">
                    Раунд {ev.roundNumber}: {ev.title}
                  </div>
                  <div style={{ color: "var(--text-muted)" }}>{ev.description}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Catastrophe & Bunker Dossier (NO survivalRequirement hint!) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {bunker.catastrophe && (
          <div className="pact-surface rounded-3xl p-4 sm:p-5 space-y-3">
            <div className="h-28 sm:h-32 w-full rounded-2xl overflow-hidden relative border border-white/10">
              <img
                src={BUNKER_BOARD_IMAGES.CATASTROPHE}
                alt={bunker.catastrophe.title}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
              <div className="absolute bottom-2.5 left-3 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-amber-300">
                <ShieldAlert className="w-4 h-4" />
                <span>Катастрофа снаружи</span>
              </div>
            </div>
            <h2 className="font-display text-base sm:text-lg font-bold">{bunker.catastrophe.title}</h2>
            <p className="text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
              {bunker.catastrophe.description}
            </p>
          </div>
        )}

        {bunker.facility && (
          <div className="pact-surface rounded-3xl p-4 sm:p-5 space-y-3">
            <div className="h-28 sm:h-32 w-full rounded-2xl overflow-hidden relative border border-white/10">
              <img
                src={BUNKER_BOARD_IMAGES.FACILITY}
                alt={bunker.facility.title}
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
              <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between gap-2 text-white">
                <span className="text-xs font-bold uppercase tracking-wide text-emerald-300">
                  Параметры убежища
                </span>
                <span className="text-[11px] font-bold bg-black/70 px-2 py-0.5 rounded-lg border border-white/15">
                  {bunker.facility.areaSqm} м² • {bunker.facility.foodMonths} мес.
                </span>
              </div>
            </div>
            <h2 className="font-display text-base sm:text-lg font-bold">{bunker.facility.title}</h2>
            <p className="text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
              {bunker.facility.conditionNote}
            </p>
            <p className="text-xs font-semibold text-rose-500 pt-1">
              Проблема: {bunker.facility.problemDescription}
            </p>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-3 sm:space-y-5">
      <ActionCallout
        callout={callout}
        suppressed={overlaySuppressed}
        onDismiss={dismissCallout}
      />

      {/* Sticky Compact Mobile Phase Header + Segmented Tabs (< md) */}
      <div className="md:hidden sticky top-0 z-20 -mx-3 px-3 pt-1.5 pb-2 space-y-2 backdrop-blur-md" style={{ backgroundColor: "color-mix(in srgb, var(--bg-canvas) 92%, transparent)" }}>
        <div className="pact-surface rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-display text-xs font-extrabold truncate flex items-center gap-1.5">
              <span>{renderPhaseLabelShort()}</span>
              {((!tvMode && gs.phaseCode === "BUNKER_REVEAL" && isMyTurn) ||
                (!tvMode && gs.phaseCode === "BUNKER_SPEECH" && isMyTurn) ||
                (!tvMode && isVotingPhase && me.isAlive && !hasVoted)) && (
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping shrink-0" />
              )}
            </div>
            <div className="text-[10px] font-semibold" style={{ color: "var(--text-muted)" }}>
              Раунд {gs.roundNumber} ({bunker.isVotingRound ? "с голосом" : "без изгнания"}) • Мест: {bunker.slotsTotal}
            </div>
          </div>
          {isVotingPhase && !tvMode && me.isAlive ? null : gs.phaseEndsAt ? (
            <CountdownTimer endsAt={gs.phaseEndsAt} />
          ) : noTimerMode && (gs.phaseCode === "BUNKER_REVEAL" || gs.phaseCode === "BUNKER_SPEECH") ? (
            <span className="text-[10px] font-bold px-2 py-1 rounded-lg pact-well shrink-0">
              Без таймера
            </span>
          ) : null}
        </div>

        {/* Segmented Tabs — consistent icon style across all tabs */}
        <div className={`grid gap-1 pact-well p-1 rounded-2xl ${tvMode ? "grid-cols-2" : "grid-cols-3"}`}>
          {!tvMode && (
            <button
              type="button"
              onClick={() => setActiveTab("cards")}
              className={`relative py-2 px-1.5 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer whitespace-nowrap ${
                activeTab === "cards" ? "pact-btn-primary" : "opacity-80"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              <span>Мои карты</span>
              <span
                className={`px-1.5 py-0.5 rounded-full text-[9px] font-extrabold leading-none ${
                  activeTab === "cards" ? "bg-black/20" : "pact-surface"
                }`}
              >
                {myHiddenCharacteristicsCount}
              </span>
              {canRevealNow && activeTab !== "cards" && (
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-amber-500 animate-ping" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab("table")}
            className={`relative py-2 px-1.5 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer whitespace-nowrap ${
              activeTab === "table" ? "pact-btn-primary" : "opacity-80"
            }`}
          >
            <Table2 className="w-3.5 h-3.5 shrink-0" />
            <span>Стол</span>
            {isVotingPhase && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[9px] font-extrabold leading-none ${
                  activeTab === "table" ? "bg-black/20" : "pact-tone-badge-rose"
                }`}
              >
                {bunker.votedPlayerIds.length}/{alivePlayers.length}
              </span>
            )}
            {!tvMode && isVotingPhase && me.isAlive && !hasVoted && activeTab !== "table" && (
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("bunker")}
            className={`relative py-2 px-1.5 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer whitespace-nowrap ${
              activeTab === "bunker" ? "pact-btn-primary" : "opacity-80"
            }`}
          >
            <Home className="w-3.5 h-3.5 shrink-0" />
            <span>Бункер</span>
            {hasUnreadEvent && (
              <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
            )}
          </button>
        </div>
      </div>

      {/* Desktop Phase Timeline (md+) */}
      <div className="hidden md:flex pact-surface rounded-2xl p-3 flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {BUNKER_PHASES.map((ph, idx) => {
            const active =
              gs.phaseCode === ph.code ||
              (gs.phaseCode === "BUNKER_SPEECH" && ph.code === "BUNKER_REVEAL") ||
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
          {gs.phaseEndsAt ? (
            <CountdownTimer endsAt={gs.phaseEndsAt} />
          ) : noTimerMode && (gs.phaseCode === "BUNKER_REVEAL" || gs.phaseCode === "BUNKER_SPEECH") ? (
            <span className="text-xs font-bold px-2.5 py-1 rounded-lg pact-well">
              Без таймера
            </span>
          ) : null}
        </div>
      </div>

      {/* Finale Verdict (ALWAYS on top above tabs!) */}
      {gs.phaseCode === "BUNKER_RESULT" && (
        <section className="pact-surface rounded-3xl p-5 sm:p-6 text-center space-y-4">
          <h2 className="font-display text-xl sm:text-2xl font-extrabold" style={{ color: "var(--accent)" }}>
            Итоги Бункера
          </h2>
          <p className="text-sm sm:text-base leading-relaxed max-w-xl mx-auto">
            {gs.winnerSummary}
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-1">
            {alivePlayers.map((p) => (
              <span
                key={p.id}
                className="px-3 py-1.5 rounded-xl text-xs sm:text-sm font-bold"
                style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
              >
                В бункере: {p.nickname}
              </span>
            ))}
          </div>
          {isHost && (
            <div className="flex flex-wrap justify-center gap-2.5 pt-2">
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
                className="pact-well px-5 py-3 rounded-2xl text-sm font-semibold text-rose-500 inline-flex items-center gap-2 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Закрыть комнату</span>
              </button>
            </div>
          )}
        </section>
      )}

      {/* Eliminated / Round Status Banner */}
      {bunker.lastEliminatedNickname && gs.phaseCode !== "BUNKER_RESULT" && (
        <div className="pact-tone-warning rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm font-semibold border">
          {bunker.lastEliminatedNickname}
        </div>
      )}

      {/* Phase 0: Start Reveal Callout */}
      {gs.phaseCode === "BUNKER_CATASTROPHE" && (
        <div className="pact-surface rounded-2xl sm:rounded-3xl p-4 sm:p-6 text-center space-y-2.5">
          <h3 className="font-display text-base sm:text-lg font-bold">Изучите катастрофу и свои карты</h3>
          <p className="text-xs sm:text-sm" style={{ color: "var(--text-muted)" }}>
            В 1-м раунде каждый обязан вскрыть карту «Профессия» и защитить её.
            {bunker.noVoteRounds > 0 && (
              <>
                {" "}
                Первые {bunker.noVoteRounds === 1 ? "раунд" : `${bunker.noVoteRounds} раунда`} проходят без голосования.
              </>
            )}
          </p>
          {isHost && (
            <button
              type="button"
              onClick={() => onAction({ action: "bunker:begin-reveal" })}
              className="pact-btn-primary px-6 py-3 rounded-2xl font-bold text-sm cursor-pointer"
            >
              Начать 1-й раунд вскрытия
            </button>
          )}
        </div>
      )}

      {/* Phase: Reveal Turn Banner (compact on mobile) */}
      {gs.phaseCode === "BUNKER_REVEAL" && !canRevealNow && (
        <div className="pact-surface rounded-2xl px-3.5 py-2.5 border flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="font-display text-xs sm:text-sm font-bold truncate">
              Сейчас вскрывает карту: {activePlayer?.nickname ?? "..."}
            </div>
            <div className="text-[11px]" style={{ color: "var(--text-muted)" }}>
              {gs.roundNumber === 1
                ? "Обязательно: Профессия"
                : "Ожидаем выбора закрытой карты"}
            </div>
          </div>
        </div>
      )}

      {/* Phase: BUNKER_SPEECH (BRIGHT CARD ON ALL SCREENS!) */}
      {gs.phaseCode === "BUNKER_SPEECH" && (
        <section
          className="pact-surface rounded-3xl p-4 sm:p-5 border-2 space-y-3"
          style={{ borderColor: "var(--accent)", backgroundColor: "var(--accent-soft)" }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Mic className="w-5 h-5 shrink-0" style={{ color: "var(--accent)" }} />
              <div className="font-display text-xs sm:text-sm font-extrabold uppercase tracking-wide" style={{ color: "var(--accent)" }}>
                {!tvMode && isMyTurn
                  ? "Ваша речь! Объясните пользу карты"
                  : `Выступление игрока ${currentReveal?.playerNickname ?? activePlayer?.nickname ?? "..."}`}
              </div>
            </div>
            <div className="hidden md:block">
              {gs.phaseEndsAt ? (
                <CountdownTimer endsAt={gs.phaseEndsAt} />
              ) : (
                <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg pact-surface">
                  Без таймера
                </span>
              )}
            </div>
          </div>

          {currentReveal && (
            <div className="pact-surface rounded-2xl p-3.5 sm:p-4 space-y-1.5">
              <div className="text-xs sm:text-sm font-bold">
                {currentReveal.playerNickname} вскрыл(а):{" "}
                <span style={{ color: "var(--accent)" }}>
                  {currentReveal.card.categoryLabel} — {currentReveal.card.title}
                </span>
              </div>
              <p className="text-xs sm:text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
                {currentReveal.card.detail}
              </p>
            </div>
          )}

          {canFinishSpeech && (
            <button
              type="button"
              onClick={() => void onAction({ action: "bunker:finish-speech" })}
              className="pact-btn-primary w-full py-3 rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Завершить выступление</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </section>
      )}

      {/* Phase: BUNKER_DISCUSS (Pause before voting!) */}
      {gs.phaseCode === "BUNKER_DISCUSS" && (
        <section className="pact-surface rounded-3xl p-4 sm:p-5 border-2 border-amber-500/50 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-amber-500 shrink-0" />
              <h3 className="font-display text-sm sm:text-lg font-extrabold">
                Обсудите, кто не попадёт в бункер
              </h3>
            </div>
            <div className="hidden md:block">
              {gs.phaseEndsAt && <CountdownTimer endsAt={gs.phaseEndsAt} />}
            </div>
          </div>
          <p className="text-xs sm:text-sm" style={{ color: "var(--text-muted)" }}>
            Все карты раунда вскрыты. Подведите итоги спора перед началом тайного голосования.
          </p>
          {isHost && (
            <button
              type="button"
              onClick={() => void onAction({ action: "bunker:begin-vote" })}
              className="pact-btn-primary w-full sm:w-auto px-5 py-3 rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Перейти к голосованию</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </section>
      )}

      {/* Mobile Tabbed Content (< md) */}
      <div className="md:hidden">
        {activeTab === "cards" && !tvMode && renderCardsSection()}
        {activeTab === "table" && renderTableSection()}
        {activeTab === "bunker" && renderBunkerDossierSection()}
      </div>

      {/* Desktop Full Content (md+) */}
      <div className="hidden md:block space-y-5">
        {renderBunkerDossierSection()}
        {!tvMode && renderCardsSection()}
        {renderTableSection()}
      </div>

      {/* Card Detail / Action Bottom Sheet Modal */}
      {selectedCard && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={selectedCard.title}
          onClick={() => setSelectedCard(null)}
        >
          <div
            className="pact-surface w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4 max-h-[88dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div
                className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide"
                style={{ color: CATEGORY_DOT_COLOR[selectedCard.categoryCode] ?? "var(--accent)" }}
              >
                <CategoryIcon code={selectedCard.categoryCode} className="w-4 h-4" />
                <span>{selectedCard.categoryLabel}</span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCard(null)}
                className="pact-well p-1.5 rounded-xl cursor-pointer"
                aria-label="Закрыть карту"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="h-36 sm:h-40 w-full rounded-2xl overflow-hidden relative border border-white/10 bg-black/40">
              <img
                src={getBunkerCategoryImage(selectedCard.categoryCode)}
                alt={selectedCard.categoryLabel}
                className="w-full h-full object-cover"
              />
              <span
                className={`absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                  getCardModalStatusLabel(selectedCard).cls
                }`}
              >
                {getCardModalStatusLabel(selectedCard).label}
              </span>
            </div>

            <div className="space-y-1.5">
              <h3 className="font-display text-lg font-extrabold leading-snug">
                {selectedCard.title}
              </h3>
              <p className="text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
                {selectedCard.detail}
              </p>
            </div>

            {canUseSpecialCard(selectedCard) && needsTarget(selectedCard.actionEffectCode) && (
              <div className="space-y-1.5">
                <label className="block text-xs font-bold">Выберите цель:</label>
                <select
                  value={specialTargetId}
                  onChange={(e) => setSpecialTargetId(e.target.value)}
                  className="pact-well w-full px-3.5 py-3 rounded-xl text-sm"
                >
                  <option value="">— Выберите игрока —</option>
                  {alivePlayers
                    .filter((p) =>
                      selectedCard.actionEffectCode === "HEAL_PLAYER" ? true : p.id !== me.id
                    )
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nickname}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div className="space-y-2 pt-1">
              {canRevealCard(selectedCard) && (
                <button
                  type="button"
                  onClick={() => void handleRevealSelected(selectedCard)}
                  className="pact-btn-primary w-full py-3.5 rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Eye className="w-4 h-4" />
                  <span>Вскрыть карту</span>
                </button>
              )}

              {canUseSpecialCard(selectedCard) && (
                <button
                  type="button"
                  onClick={() => void handleUseSpecial(selectedCard)}
                  className="pact-btn-primary w-full py-3.5 rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>Применить особую карту</span>
                </button>
              )}

              {!canRevealCard(selectedCard) && !canUseSpecialCard(selectedCard) && (
                <button
                  type="button"
                  onClick={() => setSelectedCard(null)}
                  className="pact-well w-full py-3 rounded-2xl text-sm font-bold cursor-pointer"
                >
                  Закрыть
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
