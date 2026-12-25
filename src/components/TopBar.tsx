"use client";

import React from "react";
import { Sun, Moon, HelpCircle, EyeOff, Eye, Tv } from "lucide-react";
import { PactLogo } from "./PactLogo";
import { useTheme } from "./ThemeProvider";

interface TopBarProps {
  onOpenRules: () => void;
  roomCode?: string;
  isConnected?: boolean;
  showPrivacyToggle?: boolean;
  privacyHidden?: boolean;
  onTogglePrivacy?: () => void;
  showTvToggle?: boolean;
  tvMode?: boolean;
  onToggleTv?: () => void;
}

export function TopBar({
  onOpenRules,
  roomCode,
  isConnected,
  showPrivacyToggle,
  privacyHidden,
  onTogglePrivacy,
  showTvToggle,
  tvMode,
  onToggleTv,
}: TopBarProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <header className="w-full max-w-5xl mx-auto px-3 sm:px-4 pt-3 sm:pt-4 pb-1.5 sm:pb-2 flex flex-wrap items-center justify-between gap-2">
      <PactLogo />

      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
        {roomCode && (
          <div className="pact-well px-2.5 sm:px-3 py-1.5 rounded-xl flex items-center gap-1.5 sm:gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                isConnected ? "bg-emerald-400" : "bg-amber-400 animate-pulse"
              }`}
              title={isConnected ? "Подключено" : "Переподключение..."}
            />
            <span className="font-display text-xs sm:text-sm font-bold tracking-wider">
              {roomCode}
            </span>
          </div>
        )}

        {showPrivacyToggle && onTogglePrivacy && (
          <button
            type="button"
            onClick={onTogglePrivacy}
            className={`px-2.5 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              privacyHidden ? "pact-btn-primary" : "pact-well hover:opacity-85"
            }`}
            title="Скрыть личные карты от соседа"
          >
            {privacyHidden ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
            <span className="hidden sm:inline">
              {privacyHidden ? "Показать экран" : "Скрыть карту"}
            </span>
          </button>
        )}

        {showTvToggle && onToggleTv && (
          <button
            type="button"
            onClick={onToggleTv}
            className={`px-2.5 sm:px-3 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              tvMode ? "pact-btn-primary" : "pact-well hover:opacity-85"
            }`}
            title="Режим Главного экрана для ТВ или ноутбука"
          >
            <Tv className="w-4 h-4" />
            <span className="hidden sm:inline">Главный экран</span>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenRules}
          className="pact-well px-2.5 sm:px-3 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 hover:opacity-85 cursor-pointer"
          aria-label="Как играть"
        >
          <HelpCircle className="w-4 h-4" style={{ color: "var(--accent)" }} />
          <span className="hidden sm:inline">Как играть?</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          className="pact-well p-2 sm:p-2.5 rounded-xl hover:opacity-85 cursor-pointer"
          aria-label={theme === "dark" ? "Светлая тема" : "Тёмная тема"}
          title={theme === "dark" ? "Светлая тема" : "Тёмная тема"}
        >
          {theme === "dark" ? (
            <Sun className="w-4 h-4 text-amber-300" />
          ) : (
            <Moon className="w-4 h-4 text-slate-700" />
          )}
        </button>
      </div>
    </header>
  );
}
