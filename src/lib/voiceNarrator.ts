"use client";

export type AudioCueType = "night" | "morning" | "gong" | "flash" | "heartbeat" | "ping" | "vote";
export type NarrationPlaybackState = "idle" | "playing" | "paused";

export type MafiaTrackKey =
  | "meet_mafia"
  | "night_start"
  | "night_mafia"
  | "night_don"
  | "night_commissar"
  | "night_doctor"
  | "night_maniac"
  | "night_courtesan"
  | "morning_wake"
  | "day_discuss"
  | "day_vote"
  | "game_over";

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let currentVolume = 0.9;
let currentRate = 1.0;

// Active HTMLAudioElement queue state
let activeAudio: HTMLAudioElement | null = null;
let activeQueueId = 0;
let queueTimeout: ReturnType<typeof setTimeout> | null = null;
let currentPlaybackState: NarrationPlaybackState = "idle";
const stateListeners = new Set<(state: NarrationPlaybackState) => void>();

// Night ambience nodes
let ambienceActive = false;
let ambienceGain: GainNode | null = null;
let ambienceNodes: AudioNode[] = [];
let cricketTimer: ReturnType<typeof setInterval> | null = null;

function notifyPlaybackState(next: NarrationPlaybackState) {
  currentPlaybackState = next;
  stateListeners.forEach((cb) => cb(next));
}

export function subscribeNarrationState(
  cb: (state: NarrationPlaybackState) => void
): () => void {
  stateListeners.add(cb);
  cb(currentPlaybackState);
  return () => {
    stateListeners.delete(cb);
  };
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = currentVolume;
    masterGain.connect(audioCtx.destination);
  }
  if (audioCtx.state === "suspended") {
    audioCtx.resume().catch(() => undefined);
  }
  return audioCtx;
}

function getDestination(): AudioNode | null {
  const ctx = getAudioContext();
  if (!ctx) return null;
  return masterGain ?? ctx.destination;
}

/**
 * Unlocks Web Audio and Web Speech APIs inside a direct user tap/click gesture
 * (required by iOS Safari / Android Chrome autoplay policies).
 */
export function unlockAudioAndSpeech() {
  getAudioContext();
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    const u = new SpeechSynthesisUtterance("");
    u.volume = 0;
    window.speechSynthesis.speak(u);
  } catch {
    // ignore
  }
}

export function setNarratorVolume(volume: number) {
  currentVolume = Math.min(1, Math.max(0, volume));
  if (activeAudio) {
    activeAudio.volume = currentVolume;
  }
  if (masterGain && audioCtx) {
    masterGain.gain.setTargetAtTime(currentVolume, audioCtx.currentTime, 0.05);
  }
}

export function setNarratorRate(rate: number) {
  currentRate = Math.min(1.4, Math.max(0.75, rate));
  if (activeAudio) {
    activeAudio.playbackRate = currentRate;
  }
}

/**
 * Synthesizes subtle atmospheric cues via Web Audio API (zero external audio files).
 */
export function playCue(type: AudioCueType) {
  const ctx = getAudioContext();
  const dest = getDestination();
  if (!ctx || !dest) return;

  try {
    const now = ctx.currentTime;

    if (type === "heartbeat") {
      // Double lub-dub low-frequency thump
      [0, 0.24].forEach((offset, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(idx === 0 ? 68 : 58, now + offset);
        osc.frequency.exponentialRampToValueAtTime(34, now + offset + 0.18);
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.linearRampToValueAtTime(idx === 0 ? 0.22 : 0.16, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.2);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(now + offset);
        osc.stop(now + offset + 0.22);
      });
      return;
    }

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(dest);

    if (type === "night") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(260, now);
      osc.frequency.exponentialRampToValueAtTime(110, now + 0.85);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
      osc.start(now);
      osc.stop(now + 0.92);
    } else if (type === "morning") {
      // Warm two-note dawn chime
      [523.25, 659.25].forEach((freq, idx) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "triangle";
        o.frequency.setValueAtTime(freq, now + idx * 0.18);
        g.gain.setValueAtTime(0.001, now + idx * 0.18);
        g.gain.linearRampToValueAtTime(0.09, now + idx * 0.18 + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.18 + 0.75);
        o.connect(g);
        g.connect(dest);
        o.start(now + idx * 0.18);
        o.stop(now + idx * 0.18 + 0.78);
      });
      osc.disconnect();
      gain.disconnect();
    } else if (type === "gong") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(174.61, now);
      osc.frequency.exponentialRampToValueAtTime(130.81, now + 1.4);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.16, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.45);
      osc.start(now);
      osc.stop(now + 1.5);
    } else if (type === "ping") {
      // Soft two-note turn ping
      [659.25, 880].forEach((freq, idx) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "sine";
        o.frequency.setValueAtTime(freq, now + idx * 0.09);
        g.gain.setValueAtTime(0.001, now + idx * 0.09);
        g.gain.linearRampToValueAtTime(0.065, now + idx * 0.09 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.09 + 0.22);
        o.connect(g);
        g.connect(dest);
        o.start(now + idx * 0.09);
        o.stop(now + idx * 0.09 + 0.24);
      });
      osc.disconnect();
      gain.disconnect();
    } else if (type === "vote") {
      // Gentle rising accent chime for voting start
      [523.25, 659.25, 783.99].forEach((freq, idx) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = "triangle";
        o.frequency.setValueAtTime(freq, now + idx * 0.08);
        g.gain.setValueAtTime(0.001, now + idx * 0.08);
        g.gain.linearRampToValueAtTime(0.065, now + idx * 0.08 + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.28);
        o.connect(g);
        g.connect(dest);
        o.start(now + idx * 0.08);
        o.stop(now + idx * 0.08 + 0.3);
      });
      osc.disconnect();
      gain.disconnect();
    } else {
      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, now);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.start(now);
      osc.stop(now + 0.28);
    }
  } catch {
    // Ignore audio errors on restricted devices
  }
}

function triggerCricketChirp(ctx: AudioContext, dest: AudioNode) {
  try {
    const now = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const start = now + i * 0.065;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(4150 + Math.random() * 180, start);
      g.gain.setValueAtTime(0.0005, start);
      g.gain.linearRampToValueAtTime(0.012, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0005, start + 0.045);
      osc.connect(g);
      g.connect(dest);
      osc.start(start);
      osc.stop(start + 0.05);
    }
  } catch {
    // ignore
  }
}

/**
 * Starts subtle noir night ambience (soft low-pass wind + occasional distant crickets).
 */
export function startNightAmbience() {
  if (ambienceActive) return;
  const ctx = getAudioContext();
  const dest = getDestination();
  if (!ctx || !dest) return;

  try {
    ambienceActive = true;
    const now = ctx.currentTime;

    const bus = ctx.createGain();
    bus.gain.setValueAtTime(0.001, now);
    bus.gain.linearRampToValueAtTime(0.055, now + 1.2);
    bus.connect(dest);
    ambienceGain = bus;

    // Soft filtered pink-ish wind noise
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.03 * white) / 1.03;
      lastOut = data[i];
      data[i] *= 2.8;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(340, now);

    // Subtle warm sub-drone
    const drone = ctx.createOscillator();
    drone.type = "sine";
    drone.frequency.setValueAtTime(65.41, now); // C2
    const droneGain = ctx.createGain();
    droneGain.gain.setValueAtTime(0.22, now);

    noise.connect(filter);
    filter.connect(bus);
    drone.connect(droneGain);
    droneGain.connect(bus);

    noise.start(now);
    drone.start(now);
    ambienceNodes = [noise, filter, drone, droneGain, bus];

    cricketTimer = setInterval(() => {
      if (!ambienceActive || !audioCtx || !ambienceGain) return;
      if (Math.random() < 0.65) {
        triggerCricketChirp(audioCtx, ambienceGain);
      }
    }, 3400);
  } catch {
    ambienceActive = false;
  }
}

export function stopAmbience() {
  ambienceActive = false;
  if (cricketTimer) {
    clearInterval(cricketTimer);
    cricketTimer = null;
  }
  const ctx = audioCtx;
  if (ambienceGain && ctx) {
    try {
      const now = ctx.currentTime;
      ambienceGain.gain.cancelScheduledValues(now);
      ambienceGain.gain.setValueAtTime(ambienceGain.gain.value, now);
      ambienceGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.45);
    } catch {
      // ignore
    }
  }
  const nodes = ambienceNodes;
  ambienceNodes = [];
  ambienceGain = null;
  setTimeout(() => {
    nodes.forEach((n) => {
      try {
        if ("stop" in n && typeof (n as AudioScheduledSourceNode).stop === "function") {
          (n as AudioScheduledSourceNode).stop();
        }
        n.disconnect();
      } catch {
        // ignore
      }
    });
  }, 500);
}

function pickRussianVoice(): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const ruVoices = voices.filter((v) => v.lang.toLowerCase().startsWith("ru"));
  if (ruVoices.length === 0) return null;

  return (
    ruVoices.find((v) => /dmitry|pavel|yuri|google|natural|milena|irina/i.test(v.name)) ??
    ruVoices[0]
  );
}

export function stopSpeech() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // ignore
  }
}

/**
 * Fallback browser speechSynthesis (slowed to 0.85x) used only if pre-rendered MP3 fails to load.
 */
export function speakRussian(text: string, rate = 0.85) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "ru-RU";
    utterance.rate = Math.min(1.3, Math.max(0.7, rate));
    utterance.pitch = 0.9;

    const voice = pickRussianVoice();
    if (voice) {
      utterance.voice = voice;
    }

    window.speechSynthesis.speak(utterance);
  } catch {
    // ignore speech synthesis errors
  }
}

export function stopNarration() {
  activeQueueId += 1;
  if (queueTimeout) {
    clearTimeout(queueTimeout);
    queueTimeout = null;
  }
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
      activeAudio.onended = null;
      activeAudio.onerror = null;
    } catch {
      // ignore
    }
    activeAudio = null;
  }
  stopSpeech();
  notifyPlaybackState("idle");
}

export function pauseNarration() {
  if (activeAudio && !activeAudio.paused) {
    activeAudio.pause();
    notifyPlaybackState("paused");
  } else if (typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis.speaking) {
    window.speechSynthesis.pause();
    notifyPlaybackState("paused");
  }
}

export function resumeNarration() {
  if (activeAudio && activeAudio.paused) {
    activeAudio.play().catch(() => undefined);
    notifyPlaybackState("playing");
  } else if (typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis.paused) {
    window.speechSynthesis.resume();
    notifyPlaybackState("playing");
  }
}

/**
 * Plays a sequence of pre-rendered neural voice MP3 tracks from /audio/mafia/,
 * falling back to slowed speechSynthesis only if an audio file fails to load/play.
 */
export function playMafiaTracks(
  tracks: MafiaTrackKey[],
  options?: {
    rate?: number;
    volume?: number;
    fallbackText?: string;
    gapMs?: number;
  }
) {
  if (typeof window === "undefined") return;

  stopNarration();
  if (tracks.length === 0) return;

  if (options?.rate !== undefined) currentRate = options.rate;
  if (options?.volume !== undefined) currentVolume = options.volume;

  const queueId = ++activeQueueId;
  const gapMs = options?.gapMs ?? 420;
  let index = 0;

  const playNext = () => {
    if (queueId !== activeQueueId) return;
    if (index >= tracks.length) {
      activeAudio = null;
      notifyPlaybackState("idle");
      return;
    }

    const key = tracks[index++];
    const audio = new Audio(`/audio/mafia/${key}.mp3`);
    audio.volume = currentVolume;
    audio.playbackRate = currentRate;
    activeAudio = audio;

    audio.onended = () => {
      if (queueId !== activeQueueId) return;
      if (index < tracks.length) {
        queueTimeout = setTimeout(playNext, gapMs);
      } else {
        activeAudio = null;
        notifyPlaybackState("idle");
      }
    };

    audio.onerror = () => {
      if (queueId !== activeQueueId) return;
      activeAudio = null;
      if (options?.fallbackText) {
        speakRussian(options.fallbackText, 0.85);
      }
      notifyPlaybackState("idle");
    };

    notifyPlaybackState("playing");
    audio.play().catch(() => {
      if (queueId !== activeQueueId) return;
      activeAudio = null;
      notifyPlaybackState("idle");
    });
  };

  playNext();
}
