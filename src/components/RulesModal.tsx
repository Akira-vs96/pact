"use client";

import React, { useState } from "react";
import { X, ShieldAlert, Moon, Crown, ArrowRight } from "lucide-react";
import type { GameTypeCode } from "@/lib/types";

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
  initialGame?: GameTypeCode;
}

const RULES_DATA: Record<
  GameTypeCode,
  {
    title: string;
    subtitle: string;
    players: string;
    steps: { phase: string; desc: string; tip: string }[];
  }
> = {
  BUNKER: {
    title: "Бункер",
    subtitle: "Выживет ровно половина. Докажи, что без тебя убежище не справится.",
    players: "4–16 игроков",
    steps: [
      {
        phase: "0. Катастрофа и досье",
        desc: "Все узнают угрозу снаружи и характеристики бункера. Каждый получает 8 карт: Профессия, Биология, Здоровье, Фобия, Хобби, Багаж, Факт и Особая карта.",
        tip: "В режиме «Хардкор» каждый раунд случается ЧП, меняющее ценность уже вскрытых карт!",
      },
      {
        phase: "1. Вскрытие и сводная таблица",
        desc: "По очереди игроки вскрывают по 1 карте с телефона — всё сразу попадает в общую сводную таблицу. В 1-м раунде обязательна Профессия.",
        tip: "Особую карту можно применить в нужный момент, чтобы перевернуть расклад.",
      },
      {
        phase: "2. Тайное голосование",
        desc: "Когда круг завершён, каждый тайно выбирает лишнего. При равенстве голосов — 30 секунд оправдания и переголосование.",
        tip: "Заключай пакты, но помни: мест в два раза меньше, чем вас.",
      },
      {
        phase: "3. Вердикт убежища",
        desc: "Когда остаются только счастливчики по числу мест, система оценивает их суммарную полезность против катастрофы.",
        tip: "Победа — не просто попасть внутрь, но и выжить вместе.",
      },
    ],
  },
  MAFIA: {
    title: "Мафия",
    subtitle: "Авто-ведущий с голосовой озвучкой или тихий онлайн-режим — никто не жертвует ролью.",
    players: "5–16 игроков",
    steps: [
      {
        phase: "0. Знакомство",
        desc: "Все получают тайные роли (включая 18+ роли: Куртизанка, Стриптизёр, Адвокат мафии, Оборотень). Мафия и Дон видят своих союзников.",
        tip: "За одним столом используйте шторку «Скрыть карту» от подглядывания!",
      },
      {
        phase: "1. День и выдвижение",
        desc: "Живые игроки обсуждают события и выдвигают подозреваемых на голосование прямо с телефона.",
        tip: "Следи за теми, кто слишком тихий или переводит стрелки.",
      },
      {
        phase: "2. Дневной суд",
        desc: "Тайное голосование против кандидатов. Выбывший игрок становится наблюдателем.",
        tip: "При ничьей город никого не выгоняет.",
      },
      {
        phase: "3. Ночь с Авто-ведущим",
        desc: "Русский диктор сам объявляет фазы ночи и утра. Куртизанка/Стриптизёр блокируют ходы, Адвокат даёт алиби, Оборотень при атаке мафии переходит в клан.",
        tip: "Как только все активные роли сходят, сразу наступает утро.",
      },
    ],
  },
  EMPIRE: {
    title: "Империя",
    subtitle: "Вспышка памяти для живой игры без телефонов, интерактивное дерево вассалов или режим со шпионами.",
    players: "3–16 игроков",
    steps: [
      {
        phase: "1. Тайное загадывание",
        desc: "Выбирается тема (есть и 18+ темы). Каждый вводит 1 или 2 слова, а сервер при желании тайно подмешивает слова-приманки.",
        tip: "Выбирай что-то неочевидное, чтобы тебя не раскрыли первым.",
      },
      {
        phase: "2. Отсчёт 5..1 и Вспышка",
        desc: "После обратного отсчёта список появляется на 5–10 секунд и автоматически скрывается! В режиме «Вспышка памяти» можно отложить телефоны и играть вживую.",
        tip: "Если забыли список — можно запустить голосование за повторный 5-секундный показ.",
      },
      {
        phase: "3. Захват империй",
        desc: "В интерактивном режиме выбирай цель и называй её слово: угадал — цель и все её вассалы переходят в твою Империю! Ошибся — ход переходит сопернику.",
        tip: "Вассалы помогают своему Императору советами в его ход.",
      },
    ],
  },
};

export function RulesModal({ open, onClose, initialGame = "BUNKER" }: RulesModalProps) {
  const [tab, setTab] = useState<GameTypeCode>(initialGame);

  if (!open) return null;

  const data = RULES_DATA[tab];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Как играть"
      onClick={onClose}
    >
      <div
        className="pact-surface w-full sm:max-w-2xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl p-5 sm:p-7"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-xl font-bold">Как играть?</h2>
            <p className="text-sm mt-0.5" style={{ color: "var(--text-muted)" }}>
              Разберитесь в правилах за 30 секунд без ведущего
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="pact-well p-2.5 rounded-xl hover:opacity-80 cursor-pointer"
            aria-label="Закрыть правила"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Game Tabs */}
        <div className="grid grid-cols-3 gap-1.5 sm:gap-2 mb-5">
          <button
            type="button"
            onClick={() => setTab("BUNKER")}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 sm:py-2.5 sm:px-3 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer whitespace-nowrap ${
              tab === "BUNKER" ? "pact-btn-primary" : "pact-well"
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Бункер</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("MAFIA")}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 sm:py-2.5 sm:px-3 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer whitespace-nowrap ${
              tab === "MAFIA" ? "pact-btn-primary" : "pact-well"
            }`}
          >
            <Moon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Мафия</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("EMPIRE")}
            className={`flex items-center justify-center gap-1.5 py-2 px-2 sm:py-2.5 sm:px-3 rounded-xl text-xs sm:text-sm font-semibold transition cursor-pointer whitespace-nowrap ${
              tab === "EMPIRE" ? "pact-btn-primary" : "pact-well"
            }`}
          >
            <Crown className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
            <span>Империя</span>
          </button>
        </div>

        <div className="pact-well rounded-2xl p-4 mb-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-lg font-bold">{data.title}</h3>
            <span
              className="text-xs font-semibold px-2.5 py-1 rounded-full"
              style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
            >
              {data.players}
            </span>
          </div>
          <p className="text-sm mt-1.5" style={{ color: "var(--text-muted)" }}>
            {data.subtitle}
          </p>
        </div>

        {/* Visual Phase Timeline */}
        <div className="space-y-3">
          {data.steps.map((step, i) => (
            <div
              key={step.phase}
              className="rounded-2xl p-4 border"
              style={{ borderColor: "var(--border-subtle)" }}
            >
              <div className="flex items-center gap-2 font-semibold text-sm mb-1.5">
                <span
                  className="inline-flex items-center justify-center w-6 h-6 rounded-lg text-xs font-bold"
                  style={{ backgroundColor: "var(--accent-soft)", color: "var(--accent)" }}
                >
                  {i + 1}
                </span>
                <span>{step.phase}</span>
                {i < data.steps.length - 1 && (
                  <ArrowRight className="w-3.5 h-3.5 ml-auto opacity-40" />
                )}
              </div>
              <p className="text-sm leading-relaxed">{step.desc}</p>
              <p className="text-xs mt-2 font-medium" style={{ color: "var(--accent)" }}>
                Совет: {step.tip}
              </p>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="pact-btn-primary w-full mt-5 py-3.5 rounded-2xl font-semibold text-base cursor-pointer"
        >
          Понятно, к игре
        </button>
      </div>
    </div>
  );
}
