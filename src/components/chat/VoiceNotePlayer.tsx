"use client";

import React, { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";

interface VoiceNotePlayerProps {
  src: string;
  durationMs: number | null;
}

const WAVE_BARS = [35, 65, 90, 50, 80, 100, 60, 45, 85, 70, 55, 95, 65, 40, 75, 50];

function formatDuration(ms: number): string {
  const totalSec = Math.max(1, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function VoiceNotePlayer({ src, durationMs }: VoiceNotePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [rate, setRate] = useState<1 | 1.5>(1);
  const [currentMs, setCurrentMs] = useState(0);

  const totalMs = durationMs ?? 3000;

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const onTime = () => {
      const dur = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration * 1000 : totalMs;
      const cur = audio.currentTime * 1000;
      setCurrentMs(cur);
      setProgress(Math.min(1, cur / dur));
    };

    const onEnded = () => {
      setPlaying(false);
      setProgress(0);
      setCurrentMs(0);
    };

    audio.addEventListener("timeupdate", onTime);
    audio.addEventListener("ended", onEnded);
    return () => {
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("ended", onEnded);
    };
  }, [totalMs]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      audio.playbackRate = rate;
      try {
        await audio.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    }
  };

  const toggleRate = () => {
    const next = rate === 1 ? 1.5 : 1;
    setRate(next);
    if (audioRef.current) {
      audioRef.current.playbackRate = next;
    }
  };

  return (
    <div className="flex items-center gap-2.5 min-w-[190px] py-0.5">
      <audio ref={audioRef} src={src} preload="none" />

      <button
        type="button"
        onClick={() => void togglePlay()}
        className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer pact-btn-primary"
        aria-label={playing ? "Пауза" : "Воспроизвести"}
      >
        {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-end gap-[2px] h-5">
          {WAVE_BARS.map((heightPct, idx) => {
            const barProgress = (idx + 1) / WAVE_BARS.length;
            const active = barProgress <= progress;
            return (
              <span
                key={idx}
                className="flex-1 rounded-full transition-colors"
                style={{
                  height: `${heightPct}%`,
                  backgroundColor: active ? "var(--accent)" : "var(--border-strong)",
                }}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[10px] mt-1" style={{ color: "var(--text-muted)" }}>
          <span>{playing ? formatDuration(currentMs) : formatDuration(totalMs)}</span>
          <span>ГС</span>
        </div>
      </div>

      <button
        type="button"
        onClick={toggleRate}
        className="px-1.5 py-0.5 rounded-lg text-[10px] font-bold pact-well cursor-pointer shrink-0"
        title="Скорость воспроизведения"
      >
        {rate}x
      </button>
    </div>
  );
}
