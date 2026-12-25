"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[Pact] Uncaught UI error:", error);
  }, [error]);

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <div className="pact-surface rounded-3xl p-7 max-w-md w-full text-center space-y-5">
        <div
          className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center"
          style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
        >
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="space-y-2">
          <h1 className="font-display text-xl font-extrabold">Что-то пошло не так</h1>
          <p className="text-sm leading-relaxed" style={{ color: "var(--text-muted)" }}>
            Попробуйте обновить экран или вернитесь на главную, чтобы заново войти в комнату по коду.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={reset}
            className="pact-btn-primary py-3 px-4 rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Повторить</span>
          </button>
          <Link
            href="/"
            className="pact-well py-3 px-4 rounded-2xl text-sm font-bold inline-flex items-center justify-center gap-2"
          >
            <Home className="w-4 h-4" />
            <span>На главную</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
