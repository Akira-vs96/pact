"use client";

import React, { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

interface ServerWakeBannerProps {
  active: boolean;
  delayMs?: number;
}

export function ServerWakeBanner({ active, delayMs = 2500 }: ServerWakeBannerProps) {
  const [visible, setVisible] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!active) {
      setVisible(false);
      setElapsedSec(0);
      return;
    }

    const startedAt = Date.now();
    const showTimer = window.setTimeout(() => {
      setVisible(true);
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, delayMs);

    const tick = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);

    return () => {
      window.clearTimeout(showTimer);
      window.clearInterval(tick);
    };
  }, [active, delayMs]);

  if (!active || !visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="rounded-2xl px-4 py-3 text-xs font-medium flex items-start gap-2.5 border"
      style={{
        backgroundColor: "var(--accent-soft)",
        borderColor: "var(--border-strong)",
        color: "var(--text-primary)",
      }}
    >
      <Loader2 className="w-4 h-4 shrink-0 animate-spin mt-0.5" style={{ color: "var(--accent)" }} />
      <div className="space-y-0.5">
        <div className="font-semibold">
          Сервер просыпается после паузы ({elapsedSec} с)
        </div>
        <div style={{ color: "var(--text-muted)" }}>
          На бесплатном тарифе Render первый ответ обычно занимает 15–45 секунд. Не закрывайте страницу.
        </div>
      </div>
    </div>
  );
}

/**
 * Parses JSON responses safely so Render cold-start 502/503 HTML pages show
 * an actionable message instead of throwing a SyntaxError.
 */
export async function parseJsonSafe<T = { error?: string }>(
  res: Response
): Promise<{ data: T | null; error: string | null }> {
  const text = await res.text();
  if (!text) {
    return {
      data: null,
      error: res.ok ? null : "Сервер ещё запускается — повторите через пару секунд.",
    };
  }
  try {
    const data = JSON.parse(text) as T;
    return { data, error: null };
  } catch {
    return {
      data: null,
      error: "Сервер ещё запускается — повторите через пару секунд.",
    };
  }
}
