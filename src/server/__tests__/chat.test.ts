import { describe, expect, it, vi } from "vitest";
import { computeChatPermissions } from "@/lib/chatRules";
import { purgeRoomChatInCloudflare, signChatToken, verifyChatToken } from "../chatService";

describe("Chat Visibility & Channel Isolation Rules", () => {
  it("completely disables chat and voice in IN_PERSON and PASS_AND_PLAY across all games", () => {
    for (const playModeCode of ["IN_PERSON", "PASS_AND_PLAY"]) {
      for (const gameTypeCode of ["BUNKER", "MAFIA", "EMPIRE"]) {
        const perms = computeChatPermissions({
          playModeCode,
          gameTypeCode,
          statusCode: "IN_PROGRESS",
          phaseCode: gameTypeCode === "MAFIA" ? "MAFIA_DAY" : null,
          isAlive: true,
          mafiaRoleCode: "MAFIA",
        });
        expect(perms.enabled).toBe(false);
        expect(perms.readableChannels).toEqual([]);
        expect(perms.writableChannels).toEqual([]);
        expect(perms.voiceChannel).toBeNull();
      }
    }
  });

  it("isolates Mafia Day, Night, and Dead channels strictly in ONLINE mode", () => {
    // Alive Civilian at Day -> GENERAL read/write + GENERAL voice
    const civDay = computeChatPermissions({
      playModeCode: "ONLINE",
      gameTypeCode: "MAFIA",
      statusCode: "IN_PROGRESS",
      phaseCode: "MAFIA_DAY",
      isAlive: true,
      mafiaRoleCode: "CIVILIAN",
    });
    expect(civDay.enabled).toBe(true);
    expect(civDay.readableChannels).toEqual(["GENERAL"]);
    expect(civDay.writableChannels).toEqual(["GENERAL"]);
    expect(civDay.voiceChannel).toBe("GENERAL");

    // Alive Civilian at Night -> GENERAL read-only, no write, no voice
    const civNight = computeChatPermissions({
      playModeCode: "ONLINE",
      gameTypeCode: "MAFIA",
      statusCode: "IN_PROGRESS",
      phaseCode: "MAFIA_NIGHT",
      isAlive: true,
      mafiaRoleCode: "CIVILIAN",
    });
    expect(civNight.readableChannels).toEqual(["GENERAL"]);
    expect(civNight.writableChannels).toEqual([]);
    expect(civNight.voiceChannel).toBeNull();

    // Alive Mafia / Don / Lawyer at Night -> MAFIA private write & voice
    for (const role of ["MAFIA", "DON", "LAWYER"]) {
      const mafiaNight = computeChatPermissions({
        playModeCode: "ONLINE",
        gameTypeCode: "MAFIA",
        statusCode: "IN_PROGRESS",
        phaseCode: "MAFIA_NIGHT",
        isAlive: true,
        mafiaRoleCode: role,
      });
      expect(mafiaNight.readableChannels).toEqual(["GENERAL", "MAFIA"]);
      expect(mafiaNight.writableChannels).toEqual(["MAFIA"]);
      expect(mafiaNight.voiceChannel).toBe("MAFIA");
      expect(mafiaNight.defaultChannel).toBe("MAFIA");
    }

    // Dead player -> DEAD write & voice, GENERAL read-only
    const deadPlayer = computeChatPermissions({
      playModeCode: "ONLINE",
      gameTypeCode: "MAFIA",
      statusCode: "IN_PROGRESS",
      phaseCode: "MAFIA_DAY",
      isAlive: false,
      mafiaRoleCode: "CIVILIAN",
    });
    expect(deadPlayer.readableChannels).toEqual(["GENERAL", "DEAD"]);
    expect(deadPlayer.writableChannels).toEqual(["DEAD"]);
    expect(deadPlayer.voiceChannel).toBe("DEAD");

    // Eliminated speaker during MAFIA_LAST_WORD -> temporarily allowed GENERAL write & voice
    const lastWordSpeaker = computeChatPermissions({
      playModeCode: "ONLINE",
      gameTypeCode: "MAFIA",
      statusCode: "IN_PROGRESS",
      phaseCode: "MAFIA_LAST_WORD",
      isAlive: false,
      mafiaRoleCode: "CIVILIAN",
      isLastWordSpeaker: true,
    });
    expect(lastWordSpeaker.readableChannels).toEqual(["GENERAL", "DEAD"]);
    expect(lastWordSpeaker.writableChannels).toEqual(["GENERAL"]);
    expect(lastWordSpeaker.voiceChannel).toBe("GENERAL");
  });

  it("moves eliminated Bunker players to observer DEAD channel while keeping GENERAL read-only", () => {
    const aliveBunker = computeChatPermissions({
      playModeCode: "ONLINE",
      gameTypeCode: "BUNKER",
      statusCode: "IN_PROGRESS",
      phaseCode: "BUNKER_REVEAL",
      isAlive: true,
    });
    expect(aliveBunker.writableChannels).toEqual(["GENERAL"]);
    expect(aliveBunker.voiceChannel).toBe("GENERAL");

    const deadBunker = computeChatPermissions({
      playModeCode: "ONLINE",
      gameTypeCode: "BUNKER",
      statusCode: "IN_PROGRESS",
      phaseCode: "BUNKER_REVEAL",
      isAlive: false,
    });
    expect(deadBunker.readableChannels).toEqual(["GENERAL", "DEAD"]);
    expect(deadBunker.writableChannels).toEqual(["DEAD"]);
    expect(deadBunker.voiceChannel).toBe("DEAD");
  });

  it("keeps Empire chat and voice open for all players throughout the match", () => {
    const empirePerms = computeChatPermissions({
      playModeCode: "ONLINE",
      gameTypeCode: "EMPIRE",
      statusCode: "IN_PROGRESS",
      phaseCode: "EMPIRE_GUESS",
      isAlive: true,
    });
    expect(empirePerms.enabled).toBe(true);
    expect(empirePerms.writableChannels).toEqual(["GENERAL"]);
    expect(empirePerms.voiceChannel).toBe("GENERAL");
  });
});

describe("Chat Token Signing & Cloudflare Purge Webhook", () => {
  const secret = "test-secret-key-64-chars-1234567890abcdef1234567890abcdef1234";

  it("signs and verifies valid ONLINE tokens and rejects tampered, expired, or non-ONLINE tokens", () => {
    const now = Math.floor(Date.now() / 1000);
    const validToken = signChatToken(
      {
        roomCode: "ABCD",
        playerId: "p1",
        nickname: "Алиса",
        avatarColor: "#e5a93b",
        playModeCode: "ONLINE",
        readableChannels: ["GENERAL"],
        writableChannels: ["GENERAL"],
        voiceChannel: "GENERAL",
        exp: now + 300,
      },
      secret
    );
    const verified = verifyChatToken(validToken, secret);
    expect(verified?.roomCode).toBe("ABCD");
    expect(verified?.playerId).toBe("p1");

    // Tampered signature
    expect(verifyChatToken(`${validToken}x`, secret)).toBeNull();

    // Expired token
    const expiredToken = signChatToken(
      {
        roomCode: "ABCD",
        playerId: "p1",
        nickname: "Алиса",
        avatarColor: "#e5a93b",
        playModeCode: "ONLINE",
        readableChannels: ["GENERAL"],
        writableChannels: ["GENERAL"],
        voiceChannel: "GENERAL",
        exp: now - 10,
      },
      secret
    );
    expect(verifyChatToken(expiredToken, secret)).toBeNull();

    // Non-ONLINE token rejected
    const inPersonToken = signChatToken(
      {
        roomCode: "ABCD",
        playerId: "p1",
        nickname: "Алиса",
        avatarColor: "#e5a93b",
        playModeCode: "IN_PERSON",
        readableChannels: ["GENERAL"],
        writableChannels: ["GENERAL"],
        voiceChannel: "GENERAL",
        exp: now + 300,
      },
      secret
    );
    expect(verifyChatToken(inPersonToken, secret)).toBeNull();
  });

  it("sends authenticated DELETE /api/rooms/:code/purge to Cloudflare Worker on cleanup", async () => {
    process.env.CLOUDFLARE_CHAT_URL = "https://pact-chat-worker.example.workers.dev";
    process.env.CLOUDFLARE_CHAT_SECRET = secret;

    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const ok = await purgeRoomChatInCloudflare("ab12", fetchMock as unknown as typeof fetch);

    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://pact-chat-worker.example.workers.dev/api/rooms/AB12/purge");
    expect(init.method).toBe("DELETE");
    expect((init.headers as Record<string, string>)["X-Pact-Secret"]).toBe(secret);
  });
});
