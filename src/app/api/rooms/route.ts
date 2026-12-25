import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AVATAR_PALETTE, generateRoomCode } from "@/server/engines/helpers";

const createRoomSchema = z.object({
  nickname: z.string().trim().min(2, "Имя должно быть от 2 символов").max(24, "Максимум 24 символа"),
  gameTypeCode: z.enum(["BUNKER", "MAFIA", "EMPIRE"]).default("BUNKER"),
});

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Некорректный JSON." }, { status: 400 });
  }

  try {
    const parsed = createRoomSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Некорректные данные" },
        { status: 400 }
      );
    }

    const { nickname, gameTypeCode } = parsed.data;

    let code = generateRoomCode();
    for (let attempt = 0; attempt < 8; attempt++) {
      const exists = await prisma.room.findUnique({ where: { code }, select: { id: true } });
      if (!exists) break;
      code = generateRoomCode();
    }

    const sessionToken = randomBytes(24).toString("hex");
    const avatarColor = AVATAR_PALETTE[Math.floor(Math.random() * AVATAR_PALETTE.length)];

    const DEFAULT_SUB_MODE: Record<"BUNKER" | "MAFIA" | "EMPIRE", string> = {
      BUNKER: "BUNKER_CLASSIC",
      MAFIA: "MAFIA_AUTO_HOST",
      EMPIRE: "EMPIRE_FLASH",
    };

    const result = await prisma.$transaction(async (tx) => {
      const room = await tx.room.create({
        data: {
          code,
          gameTypeCode,
          statusCode: "LOBBY",
          playModeCode: "IN_PERSON",
          subModeCode: DEFAULT_SUB_MODE[gameTypeCode],
          allowAdult: true,
          botWordsCount: 0,
          revealDurationSec: 7,
        },
      });

      const hostPlayer = await tx.sessionPlayer.create({
        data: {
          roomId: room.id,
          sessionToken,
          nickname,
          avatarColor,
          seatOrder: 1,
          isHost: true,
          isAlive: true,
          isConnected: true,
        },
      });

      await tx.room.update({
        where: { id: room.id },
        data: { hostPlayerId: hostPlayer.id },
      });

      return { room, hostPlayer };
    });

    return NextResponse.json({
      code: result.room.code,
      roomId: result.room.id,
      playerId: result.hostPlayer.id,
      sessionToken,
    });
  } catch (err) {
    console.error("[API] POST /api/rooms error:", err);
    return NextResponse.json(
      { error: "Не удалось создать комнату. Проверьте подключение к базе." },
      { status: 500 }
    );
  }
}
