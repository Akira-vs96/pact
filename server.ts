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
    handle(req, res);
  });

  const io = new SocketIOServer(httpServer, {
    path: "/socket.io",
    cors: {
      origin: "*",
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
