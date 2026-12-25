import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  normalizeAllowedVoiceMime,
  parseMessagesLimit,
  resolveCorsOrigin,
  voiceExtensionForMime,
} from "../../../cloudflare-worker/src/validation";

describe("Cloudflare Worker validation helpers", () => {
  it("accepts allowed audio MIME types (stripping codecs) and rejects unsafe types", () => {
    expect(normalizeAllowedVoiceMime("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(normalizeAllowedVoiceMime("AUDIO/OGG; codecs=opus")).toBe("audio/ogg");
    expect(normalizeAllowedVoiceMime("audio/mp4")).toBe("audio/mp4");
    expect(normalizeAllowedVoiceMime("audio/mpeg")).toBe("audio/mpeg");
    expect(normalizeAllowedVoiceMime("audio/aac")).toBe("audio/aac");
    expect(normalizeAllowedVoiceMime("audio/wav")).toBe("audio/wav");

    expect(normalizeAllowedVoiceMime("text/html")).toBeNull();
    expect(normalizeAllowedVoiceMime("application/javascript")).toBeNull();
    expect(normalizeAllowedVoiceMime("image/svg+xml")).toBeNull();
    expect(normalizeAllowedVoiceMime("audio/svg+xml")).toBeNull();
  });

  it("maps MIME types to safe extensions", () => {
    expect(voiceExtensionForMime("audio/ogg")).toBe("ogg");
    expect(voiceExtensionForMime("audio/mp4")).toBe("m4a");
    expect(voiceExtensionForMime("audio/aac")).toBe("m4a");
    expect(voiceExtensionForMime("audio/mpeg")).toBe("mp3");
    expect(voiceExtensionForMime("audio/wav")).toBe("wav");
    expect(voiceExtensionForMime("audio/webm")).toBe("webm");
  });

  it("parses message limits safely without NaN", () => {
    expect(parseMessagesLimit(null)).toBe(80);
    expect(parseMessagesLimit("")).toBe(80);
    expect(parseMessagesLimit("abc")).toBe(80);
    expect(parseMessagesLimit("-5")).toBe(1);
    expect(parseMessagesLimit("0")).toBe(1);
    expect(parseMessagesLimit("999")).toBe(100);
    expect(parseMessagesLimit("25")).toBe(25);
  });

  it("resolves CORS origin against optional allowlist", () => {
    expect(resolveCorsOrigin("https://example.com")).toBe("https://example.com");
    expect(resolveCorsOrigin(null)).toBe("*");
    expect(
      resolveCorsOrigin("https://pact.example.com", "https://pact.example.com, https://other.example.com")
    ).toBe("https://pact.example.com");
    expect(
      resolveCorsOrigin("https://evil.example.com", "https://pact.example.com, https://other.example.com")
    ).toBe("https://pact.example.com");
  });
});

beforeEach(() => {
  vi.restoreAllMocks();
});
