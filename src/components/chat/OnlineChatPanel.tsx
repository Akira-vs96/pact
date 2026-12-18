"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Lock,
  MessageSquare,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Send,
  Square,
  X,
} from "lucide-react";
import type { ChatChannel } from "@/lib/chatRules";
import type { RoomChatConfig } from "@/lib/types";
import { useOnlineChat } from "@/hooks/useOnlineChat";
import { useLiveVoice } from "@/hooks/useLiveVoice";
import { VoiceNotePlayer } from "./VoiceNotePlayer";

interface OnlineChatPanelProps {
  roomCode: string;
  myPlayerId: string;
  chatConfig: RoomChatConfig;
  onRoomClosed?: (message: string) => void;
}

const CHANNEL_LABELS: Record<ChatChannel, string> = {
  GENERAL: "Общий",
  MAFIA: "Клан Мафии",
  DEAD: "Наблюдатели",
};

function RemoteAudioPlayer({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    if (ref.current) {
      ref.current.srcObject = stream;
      void ref.current.play().catch(() => {});
    }
  }, [stream]);
  return <audio ref={ref} autoPlay playsInline className="hidden" />;
}

function formatClock(unixSec: number): string {
  const d = new Date(unixSec * 1000);
  return d.toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });
}

export function OnlineChatPanel({
  roomCode,
  myPlayerId,
  chatConfig,
  onRoomClosed,
}: OnlineChatPanelProps) {
  const [desktopOpen, setDesktopOpen] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeChannel, setActiveChannel] = useState<ChatChannel>(chatConfig.defaultChannel);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  // Voice Note recording state
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordChunksRef = useRef<BlobPart[]>([]);
  const recordStartRef = useRef<number>(0);
  const recordTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordCancelRef = useRef(false);

  const listEndRef = useRef<HTMLDivElement | null>(null);

  const isAnyOpen = desktopOpen || mobileOpen;
  const {
    messagesByChannel,
    voicePeers,
    wsConnected,
    unreadCount,
    chatError,
    setChatError,
    sendText,
    sendVoiceNote,
    sendVoiceWsState,
  } = useOnlineChat(roomCode, chatConfig, isAnyOpen, onRoomClosed);

  const {
    joined: voiceJoined,
    joining: voiceJoining,
    muted: voiceMuted,
    speaking: voiceSpeaking,
    voiceError,
    remoteStreams,
    joinVoice,
    leaveVoice,
    toggleMute,
  } = useLiveVoice({
    roomCode,
    myPlayerId,
    chatConfig,
    voicePeers,
    sendVoiceWsState,
  });

  // Keep activeChannel valid when readableChannels or defaultChannel changes (e.g. Mafia Night)
  useEffect(() => {
    if (!chatConfig.readableChannels.includes(activeChannel)) {
      setActiveChannel(chatConfig.defaultChannel);
    } else if (
      chatConfig.defaultChannel === "MAFIA" &&
      chatConfig.readableChannels.includes("MAFIA")
    ) {
      setActiveChannel("MAFIA");
    } else if (
      chatConfig.defaultChannel === "DEAD" &&
      chatConfig.readableChannels.includes("DEAD")
    ) {
      setActiveChannel("DEAD");
    }
  }, [chatConfig.defaultChannel, chatConfig.readableChannels, activeChannel]);

  const currentMessages = messagesByChannel[activeChannel] ?? [];
  const canWriteActive = chatConfig.writableChannels.includes(activeChannel);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [currentMessages.length, activeChannel, mobileOpen, desktopOpen]);

  const handleSendText = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!canWriteActive || sending) return;
    const text = draft.trim();
    if (!text) return;
    setSending(true);
    const ok = await sendText(activeChannel, text);
    if (ok) setDraft("");
    setSending(false);
  };

  const stopRecording = (cancel = false) => {
    recordCancelRef.current = cancel;
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setRecording(false);
    setRecordSec(0);
  };

  const startRecording = async () => {
    if (!canWriteActive || recording) return;
    setChatError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/ogg;codecs=opus")
          ? "audio/ogg;codecs=opus"
          : "";
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      recordChunksRef.current = [];
      recordCancelRef.current = false;
      recordStartRef.current = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (recordCancelRef.current) return;
        const durationMs = Date.now() - recordStartRef.current;
        const mime = recorder.mimeType || "audio/webm";
        const blob = new Blob(recordChunksRef.current, { type: mime });
        if (blob.size > 0 && durationMs >= 400) {
          void sendVoiceNote(activeChannel, blob, durationMs);
        }
      };

      recorder.start();
      setRecording(true);
      setRecordSec(0);

      recordTimerRef.current = setInterval(() => {
        const elapsed = Math.floor((Date.now() - recordStartRef.current) / 1000);
        setRecordSec(elapsed);
        if (elapsed >= 30) {
          stopRecording(false);
        }
      }, 250);
    } catch {
      setChatError("Нет доступа к микрофону для записи ГС.");
    }
  };

  const renderChatBody = () => (
    <div className="flex flex-col h-full min-h-0">
      {/* Channel Tabs + Connection */}
      <div className="px-3.5 pt-3 pb-2 border-b space-y-2" style={{ borderColor: "var(--border-subtle)" }}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            {chatConfig.readableChannels.map((ch) => {
              const active = ch === activeChannel;
              return (
                <button
                  key={ch}
                  type="button"
                  onClick={() => setActiveChannel(ch)}
                  className={`px-2.5 py-1 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                    active ? "pact-btn-primary" : "pact-well hover:opacity-85"
                  }`}
                >
                  {CHANNEL_LABELS[ch]}
                </button>
              );
            })}
          </div>
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${wsConnected ? "bg-emerald-400" : "bg-amber-400 animate-pulse"}`}
            title={wsConnected ? "Чат подключён" : "Переподключение чата..."}
          />
        </div>

        {/* Live Voice Channel Bar */}
        <div className="pact-well rounded-2xl p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] font-bold flex items-center gap-1.5 min-w-0">
              <PhoneCall className="w-3.5 h-3.5 shrink-0" style={{ color: "var(--accent)" }} />
              <span className="truncate">
                {chatConfig.voiceChannel
                  ? `Голос: ${CHANNEL_LABELS[chatConfig.voiceChannel]}`
                  : "Голос заблокирован"}
              </span>
            </div>

            {chatConfig.voiceChannel && (
              <div className="flex items-center gap-1.5 shrink-0">
                {!voiceJoined ? (
                  <button
                    type="button"
                    disabled={voiceJoining}
                    onClick={() => void joinVoice()}
                    className="pact-btn-primary px-2.5 py-1 rounded-xl text-[11px] font-bold cursor-pointer"
                  >
                    {voiceJoining ? "Вход..." : "Войти"}
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={toggleMute}
                      className={`p-1.5 rounded-xl cursor-pointer ${
                        voiceMuted ? "bg-rose-500/20 text-rose-400" : "bg-emerald-500/20 text-emerald-400"
                      }`}
                      title={voiceMuted ? "Включить микрофон" : "Выключить микрофон"}
                    >
                      {voiceMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={leaveVoice}
                      className="p-1.5 rounded-xl bg-rose-500/20 text-rose-400 cursor-pointer"
                      title="Выйти из голосового канала"
                    >
                      <PhoneOff className="w-3.5 h-3.5" />
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {voicePeers.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {voicePeers.map((peer) => {
                const isMeSpeaking = peer.playerId === myPlayerId ? voiceSpeaking && !voiceMuted : peer.speaking;
                return (
                  <div
                    key={peer.playerId}
                    className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border transition-all ${
                      isMeSpeaking
                        ? "border-emerald-400 bg-emerald-500/15"
                        : "border-transparent bg-black/20"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isMeSpeaking ? "bg-emerald-400 animate-pulse" : ""
                      }`}
                      style={!isMeSpeaking ? { backgroundColor: peer.avatarColor } : undefined}
                    />
                    <span className="truncate max-w-[84px]">{peer.nickname}</span>
                    {peer.muted && <MicOff className="w-2.5 h-2.5 text-rose-400" />}
                  </div>
                );
              })}
            </div>
          )}

          {voiceError && (
            <div className="text-[11px] text-rose-400 font-semibold">{voiceError}</div>
          )}
        </div>

        {chatConfig.phaseNotice && (
          <div className="text-[11px] font-semibold px-2.5 py-1.5 rounded-xl bg-amber-500/10 text-amber-300 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>{chatConfig.phaseNotice}</span>
          </div>
        )}
      </div>

      {/* Messages List */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5 min-h-[180px]">
        {currentMessages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-center text-xs px-4" style={{ color: "var(--text-muted)" }}>
            Пока пусто. Напишите сообщение или запишите голосовое!
          </div>
        ) : (
          currentMessages.map((msg) => {
            const isMine = msg.playerId === myPlayerId;
            return (
              <div key={msg.id} className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}>
                <div className="flex items-center gap-1.5 mb-0.5 px-1">
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: msg.avatarColor }}
                  />
                  <span className="text-[11px] font-bold">{msg.nickname}</span>
                  <span className="text-[10px]" style={{ color: "var(--text-muted)" }}>
                    {formatClock(msg.createdAt)}
                  </span>
                </div>
                <div
                  className={`max-w-[88%] rounded-2xl px-3 py-2 text-xs leading-relaxed break-words ${
                    isMine ? "pact-well border border-[var(--accent)]/40" : "pact-well"
                  }`}
                >
                  {msg.kind === "VOICE" && msg.voiceUrl ? (
                    <VoiceNotePlayer
                      src={`${chatConfig.workerUrl}${msg.voiceUrl}?token=${encodeURIComponent(chatConfig.token)}`}
                      durationMs={msg.voiceDurationMs}
                    />
                  ) : (
                    <span>{msg.textContent}</span>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div ref={listEndRef} />
      </div>

      {/* Input / Voice Note Recorder Footer */}
      <div className="p-3 border-t space-y-1.5" style={{ borderColor: "var(--border-subtle)" }}>
        {chatError && (
          <div className="text-[11px] font-semibold text-rose-400 px-1">{chatError}</div>
        )}

        {!canWriteActive ? (
          <div className="pact-well rounded-2xl px-3 py-2.5 text-xs font-semibold text-center" style={{ color: "var(--text-muted)" }}>
            Отправка в этот канал сейчас недоступна
          </div>
        ) : recording ? (
          <div className="pact-well rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-rose-400">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" />
              <span>Запись ГС... {recordSec} / 30с</span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => stopRecording(true)}
                className="p-1.5 rounded-xl pact-well text-xs cursor-pointer"
                title="Отменить"
              >
                <X className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => stopRecording(false)}
                className="pact-btn-primary px-3 py-1.5 rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Отправить</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSendText} className="flex items-center gap-1.5">
            <input
              type="text"
              maxLength={500}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={`Написать в «${CHANNEL_LABELS[activeChannel]}»...`}
              className="pact-well flex-1 min-w-0 px-3 py-2.5 rounded-2xl text-xs focus:outline-none focus:ring-1"
            />
            <button
              type="button"
              onClick={() => void startRecording()}
              className="pact-well p-2.5 rounded-2xl hover:opacity-85 cursor-pointer shrink-0"
              title="Записать голосовое сообщение (до 30 сек)"
              aria-label="Записать голосовое сообщение"
            >
              <Mic className="w-4 h-4" style={{ color: "var(--accent)" }} />
            </button>
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              className="pact-btn-primary p-2.5 rounded-2xl cursor-pointer shrink-0"
              aria-label="Отправить сообщение"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Hidden audio elements for remote Live Voice streams */}
      {remoteStreams.map((s) => (
        <RemoteAudioPlayer key={s.key} stream={s.stream} />
      ))}

      {/* Desktop Collapsible Side Panel */}
      <aside className="hidden lg:flex shrink-0 items-start">
        {desktopOpen ? (
          <div className="w-80 xl:w-96 sticky top-4 h-[calc(100vh-5.5rem)] pact-surface rounded-3xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: "var(--border-subtle)" }}>
              <div className="flex items-center gap-2 font-display text-sm font-bold">
                <MessageSquare className="w-4 h-4" style={{ color: "var(--accent)" }} />
                <span>Онлайн-чат</span>
              </div>
              <button
                type="button"
                onClick={() => setDesktopOpen(false)}
                className="pact-well p-1.5 rounded-xl cursor-pointer hover:opacity-85"
                title="Свернуть чат"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 min-h-0">{renderChatBody()}</div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setDesktopOpen(true)}
            className="sticky top-4 pact-surface px-3 py-3 rounded-2xl flex items-center gap-2 text-xs font-bold cursor-pointer hover:opacity-90"
            title="Развернуть чат"
          >
            <ChevronLeft className="w-4 h-4" style={{ color: "var(--accent)" }} />
            <MessageSquare className="w-4 h-4" style={{ color: "var(--accent)" }} />
            <span>Чат</span>
            {unreadCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] pact-btn-primary">
                {unreadCount}
              </span>
            )}
          </button>
        )}
      </aside>

      {/* Mobile Floating Button + Bottom Sheet (390x844 friendly) */}
      <div className="lg:hidden">
        {!mobileOpen && (
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="fixed bottom-4 right-4 z-30 pact-btn-primary px-4 py-3 rounded-full shadow-xl flex items-center gap-2 text-xs font-bold cursor-pointer"
            aria-label="Открыть чат"
          >
            <MessageSquare className="w-4 h-4" />
            <span>Чат</span>
            {voiceJoined && <span className="w-2 h-2 rounded-full bg-emerald-300 animate-pulse" />}
            {unreadCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-black/30 text-[10px] font-extrabold">
                {unreadCount}
              </span>
            )}
          </button>
        )}

        {mobileOpen && (
          <div className="fixed inset-0 z-40 flex flex-col justify-end bg-black/60 backdrop-blur-xs">
            <div
              className="flex-1"
              onClick={() => setMobileOpen(false)}
              aria-hidden="true"
            />
            <div className="pact-surface rounded-t-3xl h-[75dvh] max-h-[600px] flex flex-col overflow-hidden">
              <div className="px-4 py-3 border-b flex items-center justify-between" style={{ borderColor: "var(--border-subtle)" }}>
                <div className="flex items-center gap-2 font-display text-sm font-bold">
                  <MessageSquare className="w-4 h-4" style={{ color: "var(--accent)" }} />
                  <span>Онлайн-чат</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="pact-well p-1.5 rounded-xl cursor-pointer"
                  aria-label="Закрыть чат"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0">{renderChatBody()}</div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
