const ALLOWED_VOICE_MIME_TYPES = new Set([
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
  "audio/mpeg",
  "audio/aac",
  "audio/wav",
]);

/**
 * Normalizes and validates uploaded audio MIME types (strips parameters like ;codecs=opus).
 * Returns the canonical base MIME type or null when disallowed.
 */
export function normalizeAllowedVoiceMime(rawMime: string | null | undefined): string | null {
  const base = (rawMime ?? "audio/webm").split(";")[0]?.trim().toLowerCase() ?? "";
  if (!ALLOWED_VOICE_MIME_TYPES.has(base)) {
    return null;
  }
  return base;
}

export function voiceExtensionForMime(baseMime: string): string {
  switch (baseMime) {
    case "audio/ogg":
      return "ogg";
    case "audio/mp4":
    case "audio/aac":
      return "m4a";
    case "audio/mpeg":
      return "mp3";
    case "audio/wav":
      return "wav";
    default:
      return "webm";
  }
}

/**
 * Parses GET /messages `limit` query param safely without returning NaN.
 */
export function parseMessagesLimit(raw: string | null | undefined, fallback = 80): number {
  if (raw === null || raw === undefined || raw.trim() === "") {
    return fallback;
  }
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.min(100, Math.max(1, parsed));
}

export function resolveCorsOrigin(
  requestOrigin: string | null,
  allowedOriginsEnv?: string
): string {
  if (!allowedOriginsEnv || !allowedOriginsEnv.trim()) {
    return requestOrigin ?? "*";
  }
  const allowlist = allowedOriginsEnv
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  if (allowlist.length === 0) {
    return requestOrigin ?? "*";
  }
  if (requestOrigin && allowlist.includes(requestOrigin)) {
    return requestOrigin;
  }
  return allowlist[0];
}
