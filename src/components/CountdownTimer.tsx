"use client";

import React, { useEffect, useState } from "react";
import { Clock } from "lucide-react";

export function CountdownTimer({
  endsAt,
  label,
}: {
  endsAt: string | null;
  label?: string;
}) {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    if (!endsAt) {
      setSecondsLeft(null);
      return;
    }

    const update = () => {
      const diff = Math.max(0, Math.ceil((new Date(endsAt).getTime() - Date.now()) / 1000));
      setSecondsLeft(diff);
    };
    update();
    const id = setInterval(update, 500);
    return () => clearInterval(id);
  }, [endsAt]);

  if (secondsLeft === null) return null;

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const formatted = `${mins}:${secs.toString().padStart(2, "0")}`;
  const urgent = secondsLeft <= 10;

  return (
    <div
      className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl text-sm font-bold border ${
        urgent ? "border-rose-500/60 text-rose-400 animate-pulse" : ""
      }`}
      style={
        !urgent
          ? {
              backgroundColor: "var(--accent-soft)",
              borderColor: "var(--accent)",
              color: "var(--accent)",
            }
          : { backgroundColor: "rgba(244, 63, 94, 0.14)" }
      }
    >
      <Clock className="w-4 h-4" />
      {label && <span className="font-medium opacity-85">{label}</span>}
      <span className="font-display tabular-nums">{formatted}</span>
    </div>
  );
}
