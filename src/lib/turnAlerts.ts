"use client";

import { playCue, type AudioCueType } from "./voiceNarrator";

const STORAGE_KEY = "pact_alert_sound";

export function isAlertSoundEnabled(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const val = window.localStorage.getItem(STORAGE_KEY);
    if (val === "0" || val === "false") return false;
    return true;
  } catch {
    return true;
  }
}

export function setAlertSoundEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // ignore storage errors
  }
}

/**
 * Triggers gentle haptic vibration and an optional soft sound cue for turn/vote alerts.
 * Respects both the user's saved mute preference and per-mode silent mode (e.g. MAFIA_ONLINE).
 */
export function triggerTurnFeedback(options: {
  tone?: AudioCueType;
  pattern?: number | number[];
  silentMode?: boolean;
}): void {
  if (typeof window === "undefined") return;

  const { tone = "ping", pattern = [80, 40, 80], silentMode = false } = options;

  try {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      navigator.vibrate?.(pattern);
    }
  } catch {
    // ignore unsupported vibration API
  }

  if (!silentMode && isAlertSoundEnabled()) {
    playCue(tone);
  }
}
