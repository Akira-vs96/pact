"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RoomChatConfig } from "@/lib/types";
import type { VoicePeerItem } from "./useOnlineChat";

interface UseLiveVoiceOptions {
  roomCode: string;
  myPlayerId: string;
  chatConfig: RoomChatConfig | null;
  voicePeers: VoicePeerItem[];
  sendVoiceWsState: (payload: {
    type: "voice:state" | "voice:leave";
    sessionId?: string | null;
    trackName?: string | null;
    muted?: boolean;
    speaking?: boolean;
  }) => void;
}

interface CallsNewSessionRes {
  sessionId: string;
}

interface CallsTracksRes {
  requiresImmediateRenegotiation?: boolean;
  sessionDescription?: RTCSessionDescriptionInit;
  tracks?: Array<{
    mid?: string;
    trackName?: string;
    errorCode?: string;
  }>;
}

export function useLiveVoice({
  roomCode,
  myPlayerId,
  chatConfig,
  voicePeers,
  sendVoiceWsState,
}: UseLiveVoiceOptions) {
  const [joined, setJoined] = useState(false);
  const [joining, setJoining] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Array<{ key: string; stream: MediaStream }>>([]);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const trackNameRef = useRef<string | null>(null);
  const subscribedKeysRef = useRef<Set<string>>(new Set());
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const speakingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const speakingRef = useRef(false);
  const mutedRef = useRef(false);
  const joinedChannelRef = useRef<string | null>(null);

  const enqueue = useCallback((task: () => Promise<void>) => {
    queueRef.current = queueRef.current.then(task).catch((err) => {
      console.error("[LiveVoice] SFU operation error:", err);
    });
    return queueRef.current;
  }, []);

  const leaveVoice = useCallback(() => {
    if (speakingTimerRef.current) {
      clearInterval(speakingTimerRef.current);
      speakingTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    sessionIdRef.current = null;
    trackNameRef.current = null;
    joinedChannelRef.current = null;
    subscribedKeysRef.current.clear();
    setRemoteStreams([]);
    setJoined(false);
    setJoining(false);
    setMuted(false);
    mutedRef.current = false;
    setSpeaking(false);
    speakingRef.current = false;
    sendVoiceWsState({ type: "voice:leave" });
  }, [sendVoiceWsState]);

  const joinVoice = useCallback(async () => {
    if (!chatConfig || !chatConfig.voiceChannel || joined || joining) return;
    setJoining(true);
    setVoiceError(null);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      localStreamRef.current = stream;

      const pc = new RTCPeerConnection({
        iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }],
        bundlePolicy: "max-bundle",
      });
      pcRef.current = pc;

      pc.ontrack = (event) => {
        const remoteStream = event.streams[0] ?? new MediaStream([event.track]);
        const key = `${event.track.id}-${remoteStream.id}`;
        setRemoteStreams((prev) => {
          if (prev.some((s) => s.key === key)) return prev;
          return [...prev, { key, stream: remoteStream }];
        });
        event.track.onended = () => {
          setRemoteStreams((prev) => prev.filter((s) => s.key !== key));
        };
      };

      const audioTrack = stream.getAudioTracks()[0];
      const transceiver = pc.addTransceiver(audioTrack, { direction: "sendonly" });
      const localTrackName = `mic-${myPlayerId}-${Date.now()}`;

      // 1. Create SFU session
      const sessionRes = await fetch(
        `${chatConfig.workerUrl}/api/rooms/${roomCode}/calls/sessions/new`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${chatConfig.token}`,
          },
        }
      );
      if (!sessionRes.ok) {
        const errText = await sessionRes.text().catch(() => "");
        let detail = errText;
        try {
          const parsed = JSON.parse(errText) as { error?: string; errorDescription?: string };
          detail = parsed.errorDescription ?? parsed.error ?? errText;
        } catch {
          // use raw text
        }
        console.error("[LiveVoice] sessions/new failed:", sessionRes.status, detail);
        throw new Error(
          detail
            ? `Не удалось создать голосовой канал Cloudflare Calls: ${detail}`
            : "Не удалось создать голосовой канал Cloudflare Calls."
        );
      }
      const { sessionId } = (await sessionRes.json()) as CallsNewSessionRes;
      sessionIdRef.current = sessionId;
      trackNameRef.current = localTrackName;
      joinedChannelRef.current = chatConfig.voiceChannel;

      // 2. Publish local audio track
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      const tracksRes = await fetch(
        `${chatConfig.workerUrl}/api/rooms/${roomCode}/calls/sessions/${sessionId}/tracks/new`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${chatConfig.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            sessionDescription: {
              type: offer.type,
              sdp: offer.sdp,
            },
            tracks: [
              {
                location: "local",
                mid: transceiver.mid,
                trackName: localTrackName,
              },
            ],
          }),
        }
      );

      if (!tracksRes.ok) {
        const errText = await tracksRes.text().catch(() => "");
        let detail = errText;
        try {
          const parsed = JSON.parse(errText) as { error?: string; errorDescription?: string };
          detail = parsed.errorDescription ?? parsed.error ?? errText;
        } catch {
          // use raw text
        }
        console.error("[LiveVoice] tracks/new failed:", tracksRes.status, detail);
        throw new Error(
          detail
            ? `Не удалось подключить микрофон к голосовому каналу: ${detail}`
            : "Не удалось подключить микрофон к голосовому каналу."
        );
      }
      const tracksData = (await tracksRes.json()) as CallsTracksRes;
      if (tracksData.sessionDescription) {
        await pc.setRemoteDescription(tracksData.sessionDescription);
      }

      // 3. Local voice activity detection
      try {
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const audioCtx = new AudioCtx();
        audioCtxRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        speakingTimerRef.current = setInterval(() => {
          if (mutedRef.current) {
            if (speakingRef.current) {
              speakingRef.current = false;
              setSpeaking(false);
              sendVoiceWsState({
                type: "voice:state",
                sessionId,
                trackName: localTrackName,
                muted: true,
                speaking: false,
              });
            }
            return;
          }
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          const avg = sum / dataArray.length;
          const isNowSpeaking = avg > 16;
          if (isNowSpeaking !== speakingRef.current) {
            speakingRef.current = isNowSpeaking;
            setSpeaking(isNowSpeaking);
            sendVoiceWsState({
              type: "voice:state",
              sessionId,
              trackName: localTrackName,
              muted: mutedRef.current,
              speaking: isNowSpeaking,
            });
          }
        }, 160);
      } catch {
        // AudioContext optional
      }

      setJoined(true);
      sendVoiceWsState({
        type: "voice:state",
        sessionId,
        trackName: localTrackName,
        muted: false,
        speaking: false,
      });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Не удалось получить доступ к микрофону.";
      setVoiceError(msg);
      leaveVoice();
    } finally {
      setJoining(false);
    }
  }, [chatConfig, joined, joining, myPlayerId, roomCode, leaveVoice, sendVoiceWsState]);

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const nextMuted = !mutedRef.current;
    mutedRef.current = nextMuted;
    setMuted(nextMuted);
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    if (nextMuted) {
      speakingRef.current = false;
      setSpeaking(false);
    }
    sendVoiceWsState({
      type: "voice:state",
      sessionId: sessionIdRef.current,
      trackName: trackNameRef.current,
      muted: nextMuted,
      speaking: nextMuted ? false : speakingRef.current,
    });
  }, [sendVoiceWsState]);

  // Subscribe to remote peers' tracks via serialized queue
  useEffect(() => {
    if (!joined || !chatConfig || !pcRef.current || !sessionIdRef.current) return;

    const mySessionId = sessionIdRef.current;
    const missingPeers = voicePeers.filter(
      (p) =>
        p.playerId !== myPlayerId &&
        p.sessionId &&
        p.trackName &&
        p.voiceChannel === chatConfig.voiceChannel &&
        !subscribedKeysRef.current.has(`${p.sessionId}:${p.trackName}`)
    );

    if (missingPeers.length === 0) return;

    void enqueue(async () => {
      const pc = pcRef.current;
      if (!pc || !sessionIdRef.current) return;

      const tracksToPull = missingPeers
        .filter((p) => !subscribedKeysRef.current.has(`${p.sessionId}:${p.trackName}`))
        .map((p) => {
          const key = `${p.sessionId}:${p.trackName}`;
          subscribedKeysRef.current.add(key);
          return {
            location: "remote" as const,
            sessionId: p.sessionId!,
            trackName: p.trackName!,
          };
        });

      if (tracksToPull.length === 0) return;

      const pullRes = await fetch(
        `${chatConfig.workerUrl}/api/rooms/${roomCode}/calls/sessions/${mySessionId}/tracks/new`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${chatConfig.token}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ tracks: tracksToPull }),
        }
      );

      if (!pullRes.ok) {
        for (const t of tracksToPull) {
          subscribedKeysRef.current.delete(`${t.sessionId}:${t.trackName}`);
        }
        return;
      }
      const pullData = (await pullRes.json()) as CallsTracksRes;
      if (Array.isArray(pullData.tracks)) {
        for (const resTrack of pullData.tracks) {
          if (resTrack.errorCode && resTrack.trackName) {
            for (const t of tracksToPull) {
              if (t.trackName === resTrack.trackName) {
                subscribedKeysRef.current.delete(`${t.sessionId}:${t.trackName}`);
              }
            }
          }
        }
      }
      if (pullData.requiresImmediateRenegotiation && pullData.sessionDescription) {
        await pc.setRemoteDescription(pullData.sessionDescription);
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        await fetch(
          `${chatConfig.workerUrl}/api/rooms/${roomCode}/calls/sessions/${mySessionId}/renegotiate`,
          {
            method: "PUT",
            headers: {
              Authorization: `Bearer ${chatConfig.token}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              sessionDescription: {
                type: answer.type,
                sdp: answer.sdp,
              },
            }),
          }
        );
      }
    });
  }, [joined, chatConfig, voicePeers, myPlayerId, roomCode, enqueue]);

  // Leave voice automatically if voiceChannel becomes null or changes (e.g. Mafia Night)
  useEffect(() => {
    if (!joined) return;
    if (!chatConfig?.voiceChannel || chatConfig.voiceChannel !== joinedChannelRef.current) {
      leaveVoice();
    }
  }, [joined, chatConfig?.voiceChannel, leaveVoice]);

  useEffect(() => {
    return () => {
      leaveVoice();
    };
  }, [leaveVoice]);

  return {
    joined,
    joining,
    muted,
    speaking,
    voiceError,
    remoteStreams,
    joinVoice,
    leaveVoice,
    toggleMute,
  };
}
