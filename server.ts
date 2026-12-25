import { createServer } from "node:http";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
import { prisma } from "./src/lib/prisma";
import { registerSocketHandlers } from "./src/server/socketHandler";
import { startCleanupScheduler } from "./src/server/cleanup";

const dev = process.env.NODE_ENV !== "production";
const hostname = "0.0.0.0";
const port = parseInt(process.env.PORT ?? "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const httpServer = createServer((req, res) => {
    const reqUrl = req.url ?? "";
    const pathname = reqUrl.split("?")[0];
    if (req.method === "GET" && pathname === "/health") {
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(
        JSON.stringify({
          ok: true,
          service: "pact",
          uptimeSec: Math.floor(process.uptime()),
        })
      );
      return;
    }
    handle(req, res);
  });

  const allowedOriginsRaw = process.env.ALLOWED_ORIGIN?.trim();
  const corsOrigin = allowedOriginsRaw
    ? allowedOriginsRaw
        .split(",")
        .map((o) => o.trim())
        .filter(Boolean)
    : "*";

  const io = new SocketIOServer(httpServer, {
    path: "/socket.io",
    cors: {
      origin: corsOrigin,
      methods: ["GET", "POST"],
    },
    pingInterval: 10000,
    pingTimeout: 10000,
  });

  registerSocketHandlers(io);
  startCleanupScheduler();

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`> Received ${signal}, shutting down gracefully...`);
    io.close(() => {
      httpServer.close(async () => {
        try {
          await prisma.$disconnect();
        } finally {
          process.exit(0);
        }
      });
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));

  httpServer.listen(port, hostname, () => {
    console.log(`> Pact (Пакт) server ready on http://${hostname}:${port}`);
  });
});
