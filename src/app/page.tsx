"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldAlert, Moon, Crown, Sparkles, ArrowRight, Users, X } from "lucide-react";
import { TopBar } from "@/components/TopBar";
import { RulesModal } from "@/components/RulesModal";
import { ServerWakeBanner, parseJsonSafe } from "@/components/ServerWakeBanner";
import { getOrCreateClientId, saveRoomSession } from "@/hooks/useRoomSocket";
import type { GameTypeCode } from "@/lib/types";

const GAMES: {
  code: GameTypeCode;
  title: string;
  players: string;
  desc: string;
  accent: string;
  icon: React.ReactNode;
}[] = [
  {
    code: "BUNKER",
    title: "Бункер",
    players: "4–16 чел.",
    desc: "Катастрофа снаружи, мест вдвое меньше. Вскрывай карты и убеждай, что ты нужен убежищу.",
    accent: "#E5A93B",
    icon: <ShieldAlert className="w-5 h-5" />,
  },
  {
    code: "MAFIA",
    title: "Мафия",
    players: "5–16 чел.",
    desc: "Ночная дедукция без живого ведущего: тайные роли, голосования и автоматический рассвет.",
    accent: "#D63C4D",
    icon: <Moon className="w-5 h-5" />,
  },
  {
    code: "EMPIRE",
    title: "Империя",
    players: "3–16 чел.",
    desc: "Загадай слово, запомни список и угадывай соперников, чтобы собрать самую большую Империю.",
    accent: "#6B78E5",
    icon: <Crown className="w-5 h-5" />,
  },
];

export default function HomePage() {
  const router = useRouter();
  const [rulesOpen, setRulesOpen] = useState(false);
  const [mode, setMode] = useState<"join" | "create">("join");

  // Join state: 4-slot code
  const [codeChars, setCodeChars] = useState(["", "", "", ""]);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [nickname, setNickname] = useState("");
  const [selectedGame, setSelectedGame] = useState<GameTypeCode>("BUNKER");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [kickedBanner, setKickedBanner] = useState<string | null>(null);

  useEffect(() => {
    const msg = sessionStorage.getItem("pact_kicked_notice");
    if (msg) {
      sessionStorage.removeItem("pact_kicked_notice");
      setKickedBanner(msg);
    }
  }, []);

  const handleCodeChange = (index: number, raw: string) => {
    const clean = raw.toUpperCase().replace(/[^A-Z]/g, "");
    if (!clean) {
      const next = [...codeChars];
      next[index] = "";
      setCodeChars(next);
      return;
    }

    // Handle paste of full 4-char code
    if (clean.length >= 2) {
      const chars = clean.slice(0, 4).split("");
      const next = ["", "", "", ""];
      chars.forEach((ch, idx) => {
        next[idx] = ch;
      });
      setCodeChars(next);
      const focusIdx = Math.min(chars.length, 3);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...codeChars];
    next[index] = clean[0];
    setCodeChars(next);
    if (index < 3) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleCodeKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !codeChars[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const code = codeChars.join("");
    if (code.length !== 4) {
      setError("Введите 4-буквенный код комнаты.");
      return;
    }
    if (nickname.trim().length < 2) {
      setError("Введите имя (от 2 символов).");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`/api/rooms/${code}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname: nickname.trim(),
          clientId: getOrCreateClientId(),
        }),
      });
      const { data, error: parseError } = await parseJsonSafe<{
        code?: string;
        sessionToken?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data?.code || !data.sessionToken) {
        setError(data?.error ?? parseError ?? "Не удалось войти в комнату.");
        return;
      }
      saveRoomSession(data.code, data.sessionToken);
      router.push(`/room/${data.code}`);
    } catch {
      setError("Ошибка сети. Попробуйте ещё раз.");
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (nickname.trim().length < 2) {
      setError("Введите ваше имя (от 2 символов).");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nickname: nickname.trim(),
          gameTypeCode: selectedGame,
        }),
      });
      const { data, error: parseError } = await parseJsonSafe<{
        code?: string;
        sessionToken?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data?.code || !data.sessionToken) {
        setError(data?.error ?? parseError ?? "Не удалось создать комнату.");
        return;
      }
      saveRoomSession(data.code, data.sessionToken);
      router.push(`/room/${data.code}`);
    } catch {
      setError("Ошибка сети. Попробуйте ещё раз.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col">
      <TopBar onOpenRules={() => setRulesOpen(true)} />

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 py-6 sm:py-10 flex flex-col gap-8">
        {kickedBanner && (
          <div className="rounded-2xl px-4 py-3.5 text-sm font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/35 flex items-center justify-between gap-3">
            <span>{kickedBanner}</span>
            <button
              type="button"
              onClick={() => setKickedBanner(null)}
              className="p-1 rounded-lg hover:bg-rose-500/20 cursor-pointer shrink-0"
              aria-label="Закрыть уведомление"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {/* Hero + Direct Entry Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Brand Statement */}
          <section className="lg:col-span-6 space-y-5 pt-2">
            <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.12]">
              Вечерний блеф в одном касании
            </h1>
            <p className="text-base sm:text-lg leading-relaxed max-w-lg" style={{ color: "var(--text-muted)" }}>
              Договорись, чтобы выжить. Предай, чтобы победить. Создай комнату,
              раздай 4-буквенный код друзьям — и играйте со смартфонов без ведущего и регистрации.
            </p>

            {/* 3 Games Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-3 pt-2">
              {GAMES.map((g) => (
                <button
                  key={g.code}
                  type="button"
                  onClick={() => {
                    setSelectedGame(g.code);
                    setMode("create");
                  }}
                  className="pact-surface rounded-2xl p-4 text-left flex items-start gap-3.5 transition hover:translate-y-[-1px] cursor-pointer"
                >
                  <div
                    className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0"
                    style={{ backgroundColor: `${g.accent}24`, color: g.accent }}
                  >
                    {g.icon}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold">{g.title}</span>
                      <span
                        className="text-xs font-semibold inline-flex items-center gap-1"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <Users className="w-3.5 h-3.5" />
                        {g.players}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm mt-1 leading-snug" style={{ color: "var(--text-muted)" }}>
                      {g.desc}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Right: Entry Card (Mobile-First Single-Hand Friendly) */}
          <section className="lg:col-span-6 pact-surface rounded-3xl p-5 sm:p-7">
            <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl pact-well mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode("join");
                  setError(null);
                }}
                className={`py-3 rounded-xl text-sm font-bold transition cursor-pointer ${
                  mode === "join" ? "pact-btn-primary" : ""
                }`}
              >
                Войти по коду
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("create");
                  setError(null);
                }}
                className={`py-3 rounded-xl text-sm font-bold transition cursor-pointer ${
                  mode === "create" ? "pact-btn-primary" : ""
                }`}
              >
                Создать комнату
              </button>
            </div>

            {mode === "join" ? (
              <form onSubmit={handleJoin} className="space-y-5">
                <div>
                  <label className="block text-sm font-semibold mb-2.5">
                    Код комнаты (4 буквы)
                  </label>
                  <div className="grid grid-cols-4 gap-2.5 sm:gap-3">
                    {codeChars.map((ch, idx) => (
                      <input
                        key={idx}
                        ref={(el) => {
                          inputRefs.current[idx] = el;
                        }}
                        type="text"
                        inputMode="text"
                        autoCapitalize="characters"
                        maxLength={4}
                        value={ch}
                        onChange={(e) => handleCodeChange(idx, e.target.value)}
                        onKeyDown={(e) => handleCodeKeyDown(idx, e)}
                        placeholder="•"
                        aria-label={`Буква кода ${idx + 1}`}
                        className="pact-well h-16 sm:h-18 rounded-2xl text-center font-display text-2xl sm:text-3xl font-extrabold uppercase focus:outline-none focus:ring-2"
                        style={{ borderColor: ch ? "var(--accent)" : undefined }}
                      />
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="join-nickname" className="block text-sm font-semibold mb-2">
                    Твоё имя за столом
                  </label>
                  <input
                    id="join-nickname"
                    type="text"
                    maxLength={24}
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="Например: Алекс"
                    className="pact-well w-full px-4 py-3.5 rounded-2xl text-base focus:outline-none focus:ring-2"
                  />
                </div>

                {error && (
                  <div className="rounded-2xl px-4 py-3 text-sm font-medium bg-rose-500/15 text-rose-400 border border-rose-500/30">
                    {error}
                  </div>
                )}

                <ServerWakeBanner active={loading} />

                <button
                  type="submit"
                  disabled={loading}
                  className="pact-btn-primary w-full py-4 rounded-2xl font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>{loading ? "Подключение..." : "Войти в игру"}</span>
                  <ArrowRight className="w-5 h-5" />
                </button>
              </form>
            ) : (
              <form onSubmit={handleCreate} className="space-y-5">
                <div>
                  <label className="block text-sm font-semibold mb-2.5">
                    Выбери игру для старта
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {GAMES.map((g) => (
                      <button
                        key={g.code}
                        type="button"
                        onClick={() => setSelectedGame(g.code)}
                        className={`p-3 rounded-2xl border text-center transition cursor-pointer flex flex-col items-center gap-1.5 ${
                          selectedGame === g.code ? "ring-2" : "pact-well"
                        }`}
                        style={
                          selectedGame === g.code
                            ? {
                                backgroundColor: `${g.accent}22`,
                                borderColor: g.accent,
                                color: g.accent,
                              }
                            : undefined
                        }
                      >
                        {g.icon}
                        <span className="text-xs font-bold">{g.title}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="create-nickname" className="block text-sm font-semibold mb-2">
                    Имя организатора (хоста)
                  </label>
                  <input
                    id="create-nickname"
                    type="text"
                    maxLength={24}
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="Например: Катя"
                    className="pact-well w-full px-4 py-3.5 rounded-2xl text-base focus:outline-none focus:ring-2"
                  />
                </div>

                {error && (
                  <div className="rounded-2xl px-4 py-3 text-sm font-medium bg-rose-500/15 text-rose-400 border border-rose-500/30">
                    {error}
                  </div>
                )}

                <ServerWakeBanner active={loading} />

                <button
                  type="submit"
                  disabled={loading}
                  className="pact-btn-primary w-full py-4 rounded-2xl font-bold text-base inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-5 h-5" />
                  <span>{loading ? "Создаём комнату..." : "Создать комнату"}</span>
                </button>
              </form>
            )}
          </section>
        </div>
      </main>

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} initialGame={selectedGame} />
    </div>
  );
}
