"use client";

import React, { useEffect, useState } from "react";
import { Bell, CheckCircle2, Sparkles, Vote, X, Zap } from "lucide-react";

export type ActionCalloutTone = "turn" | "vote" | "event" | "info";

export interface ActionCalloutPayload {
  id: string;
  tone: ActionCalloutTone;
  title: string;
  subtitle?: string;
  actionLabel?: string;
  sticky?: boolean;
  onAction?: () => void;
}

interface ActionCalloutProps {
  callout: ActionCalloutPayload | null;
  suppressed?: boolean;
  onDismiss: () => void;
}

export function ActionCallout({ callout, suppressed = false, onDismiss }: ActionCalloutProps) {
  useEffect(() => {
    if (!callout || suppressed || callout.sticky) return;
    const t = setTimeout(onDismiss, 3200);
    return () => clearTimeout(t);
  }, [callout, suppressed, onDismiss]);

  if (!callout || suppressed) return null;

  const toneIcon =
    callout.tone === "vote" ? (
      <Vote className="w-5 h-5 shrink-0" />
    ) : callout.tone === "event" ? (
      <Zap className="w-5 h-5 shrink-0" />
    ) : callout.tone === "info" ? (
      <Bell className="w-5 h-5 shrink-0" />
    ) : (
      <Sparkles className="w-5 h-5 shrink-0" />
    );

  const toneBorder =
    callout.tone === "vote"
      ? "border-rose-500/70"
      : callout.tone === "event"
        ? "border-amber-500/70"
        : "border-[var(--accent)]";

  const toneIconBg =
    callout.tone === "vote"
      ? "bg-rose-500/18 text-rose-500"
      : callout.tone === "event"
        ? "bg-amber-500/18 text-amber-500"
        : "pact-callout-icon";

  const handleAction = () => {
    callout.onAction?.();
    onDismiss();
  };

  if (callout.sticky) {
    return (
      <div
        className="fixed inset-0 z-[45] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
        role="alertdialog"
        aria-modal="true"
        aria-label={callout.title}
      >
        <div
          className={`pact-surface rounded-3xl p-5 sm:p-6 max-w-sm w-full border-2 shadow-2xl space-y-4 ${toneBorder}`}
        >
          <div className="flex items-start gap-3">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${toneIconBg}`}>
              {toneIcon}
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <div className="font-display text-base font-extrabold leading-snug">
                {callout.title}
              </div>
              {callout.subtitle && (
                <p className="text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
                  {callout.subtitle}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleAction}
            className="pact-btn-primary w-full py-3 rounded-2xl text-sm font-bold cursor-pointer"
          >
            {callout.actionLabel ?? "Понятно"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="fixed top-16 left-1/2 -translate-x-1/2 z-[45] w-[calc(100vw-1.5rem)] max-w-md pointer-events-auto"
      role="status"
      aria-live="assertive"
    >
      <div
        className={`pact-surface rounded-2xl p-3.5 border-2 shadow-2xl flex items-center gap-3 ${toneBorder}`}
      >
        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${toneIconBg}`}>
          {toneIcon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="font-display text-xs sm:text-sm font-extrabold leading-tight">
            {callout.title}
          </div>
          {callout.subtitle && (
            <div className="text-[11px] mt-0.5 leading-snug line-clamp-2" style={{ color: "var(--text-muted)" }}>
              {callout.subtitle}
            </div>
          )}
        </div>
        {callout.onAction && (
          <button
            type="button"
            onClick={handleAction}
            className="pact-btn-primary px-3 py-1.5 rounded-xl text-[11px] font-bold shrink-0 cursor-pointer"
          >
            {callout.actionLabel ?? "Перейти"}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          className="pact-well p-1.5 rounded-lg shrink-0 cursor-pointer hover:opacity-80"
          aria-label="Закрыть уведомление"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

interface VoteStatusBannerProps {
  hasVoted: boolean;
  votedCount: number;
  totalCount: number;
  endsAt?: string | null;
  hideTimer?: boolean;
}

export function VoteStatusBanner({
  hasVoted,
  votedCount,
  totalCount,
  endsAt = null,
  hideTimer = false,
}: VoteStatusBannerProps) {
  const [secLeft, setSecLeft] = useState<number | null>(null);

  useEffect(() => {
    if (hideTimer || !endsAt) {
      setSecLeft(null);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.ceil((new Date(endsAt).getTime() - Date.now()) / 1000));
      setSecLeft(diff);
    };
    update();
    const id = setInterval(update, 500);
    return () => clearInterval(id);
  }, [endsAt, hideTimer]);

  const timeLabel =
    secLeft !== null
      ? `${Math.floor(secLeft / 60)}:${(secLeft % 60).toString().padStart(2, "0")}`
      : null;

  if (hasVoted) {
    return (
      <div className="pact-tone-success rounded-xl px-3 py-2 text-xs font-bold flex items-center justify-between gap-2 border">
        <span className="inline-flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>Ваш голос учтён ({votedCount}/{totalCount})</span>
        </span>
        {timeLabel && <span className="font-display tabular-nums opacity-85">{timeLabel}</span>}
      </div>
    );
  }

  return (
    <div className="pact-tone-warning rounded-xl px-3 py-2 text-xs font-extrabold flex items-center justify-between gap-2 border">
      <span className="inline-flex items-center gap-2">
        <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping shrink-0" />
        <span>
          Вы ещё не проголосовали{timeLabel ? ` • ${timeLabel}` : ""}
        </span>
      </span>
      <span className="font-display tabular-nums opacity-85 shrink-0">
        {votedCount}/{totalCount}
      </span>
    </div>
  );
}
