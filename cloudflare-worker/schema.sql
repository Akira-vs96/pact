CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL,
  channel TEXT NOT NULL CHECK(channel IN ('GENERAL', 'MAFIA', 'DEAD')),
  player_id TEXT NOT NULL,
  nickname TEXT NOT NULL,
  avatar_color TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('TEXT', 'VOICE')),
  text_content TEXT,
  voice_key TEXT,
  voice_mime TEXT,
  voice_duration_ms INTEGER,
  voice_size_bytes INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_chat_room_channel_created
  ON chat_messages (room_code, channel, created_at);

CREATE INDEX IF NOT EXISTS idx_chat_expires_at
  ON chat_messages (expires_at);
