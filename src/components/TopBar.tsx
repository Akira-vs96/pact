"use client";

import React from "react";
import { Sun, Moon, HelpCircle } from "lucide-react";
import { PactLogo } from "./PactLogo";
import { useTheme } from "./ThemeProvider";

interface TopBarProps {
  onOpenRules: () => void;
  roomCode?: string;
  isConnected?: boolean;
}

export function TopBar({ onOpenRules, roomCode, isConnected }: TopBarProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <header className="w-full max-w-5xl mx-auto px-4 pt-4 pb-2 flex items-center justify-between gap-3">
      <PactLogo />

      <div className="flex items-center gap-2">
        {roomCode && (
          <div className="pact-well px-3 py-1.5 rounded-xl flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                isConnected ? "bg-emerald-400" : "bg-amber-400 animate-pulse"
              }`}
              title={isConnected ? "Подключено" : "Переподключение..."}
            />
            <span className="font-display text-sm font-bold tracking-wider">
              {roomCode}
            </span>
          </div>
        )}

        <button
          type="button"
          onClick={onOpenRules}
          className="pact-well px-3 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-1.5 hover:opacity-85 cursor-pointer"
          aria-label="Как играть"
        >
          <HelpCircle className="w-4 h-4" style={{ color: "var(--accent)" }} />
          <span className="hidden sm:inline">Как играть?</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          className="pact-well p-2.5 rounded-xl hover:opacity-85 cursor-pointer"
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
