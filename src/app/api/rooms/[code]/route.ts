import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { AVATAR_PALETTE } from "@/server/engines/helpers";
import { isBannedFromRoom, registerPlayerClientId } from "@/server/roomPresence";

const joinRoomSchema = z.object({
  nickname: z.string().trim().min(2, "Имя должно быть от 2 символов").max(24, "Максимум 24 символа"),
  clientId: z.string().trim().max(64).optional(),
});

const ROOM_CODE_REGEX = /^[A-Z0-9]{4}$/;

export async function GET(
  _req: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const normalized = code.trim().toUpperCase();
    if (!ROOM_CODE_REGEX.test(normalized)) {
      return NextResponse.json({ error: "Некорректный код комнаты." }, { status: 400 });
    }

    const room = await prisma.room.findUnique({
      where: { code: normalized },
      select: {
        code: true,
        gameTypeCode: true,
        statusCode: true,
        _count: { select: { players: true } },
      },
    });

    if (!room) {
      return NextResponse.json({ error: "Комната не найдена." }, { status: 404 });
    }

    return NextResponse.json({
      code: room.code,
      gameTypeCode: room.gameTypeCode,
      statusCode: room.statusCode,
      playerCount: room._count.players,
    });
  } catch (err) {
    console.error("[API] GET /api/rooms/[code] error:", err);
    return NextResponse.json({ error: "Ошибка сервера." }, { status: 500 });
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const normalized = code.trim().toUpperCase();
  if (!ROOM_CODE_REGEX.test(normalized)) {
    return NextResponse.json({ error: "Некорректный код комнаты." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Некорректный JSON." }, { status: 400 });
  }

  try {
    const parsed = joinRoomSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Некорректное имя" },
        { status: 400 }
      );
    }

    const room = await prisma.room.findUnique({
      where: { code: normalized },
      include: { players: true, gameType: true },
    });

    if (!room) {
      return NextResponse.json({ error: "Комната с таким кодом не найдена." }, { status: 404 });
    }

    if (room.statusCode !== "LOBBY") {
      return NextResponse.json(
        { error: "Игра в этой комнате уже началась." },
        { status: 409 }
      );
    }

    if (
      isBannedFromRoom(room.id, {
        clientId: parsed.data.clientId,
        nickname: parsed.data.nickname,
      })
    ) {
      return NextResponse.json(
        { error: "Вы были исключены из этой комнаты хостом." },
        { status: 403 }
      );
    }

    if (room.players.length >= room.gameType.maxPlayers) {
      return NextResponse.json({ error: "Комната заполнена." }, { status: 409 });
    }

    const nickTaken = room.players.some(
      (p) => p.nickname.toLowerCase() === parsed.data.nickname.toLowerCase()
    );
    if (nickTaken) {
      return NextResponse.json(
        { error: "Игрок с таким именем уже есть в комнате." },
        { status: 409 }
      );
    }

    const sessionToken = randomBytes(24).toString("hex");
    const maxSeat = room.players.reduce((max, p) => Math.max(max, p.seatOrder), 0);
    const avatarColor = AVATAR_PALETTE[room.players.length % AVATAR_PALETTE.length];

    const player = await prisma.sessionPlayer.create({
      data: {
        roomId: room.id,
        sessionToken,
        nickname: parsed.data.nickname,
        avatarColor,
        seatOrder: maxSeat + 1,
        isHost: false,
        isAlive: true,
        isConnected: true,
      },
    });

    if (parsed.data.clientId) {
      registerPlayerClientId(player.id, parsed.data.clientId);
    }

    await prisma.room.update({
      where: { id: room.id },
      data: { lastActivityAt: new Date() },
    });

    return NextResponse.json({
      code: room.code,
      roomId: room.id,
      playerId: player.id,
      sessionToken,
    });
  } catch (err) {
    if (
      err &&
      typeof err === "object" &&
      "code" in err &&
      (err as { code?: unknown }).code === "P2002"
    ) {
      return NextResponse.json(
        { error: "Игрок с таким именем уже есть в комнате." },
        { status: 409 }
      );
    }
    console.error("[API] POST /api/rooms/[code] error:", err);
    return NextResponse.json({ error: "Не удалось войти в комнату." }, { status: 500 });
  }
}
