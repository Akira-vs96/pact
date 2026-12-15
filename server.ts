import { createServer } from "node:http";
import next from "next";
import { Server as SocketIOServer } from "socket.io";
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
    pingInterval: 15000,
    pingTimeout: 20000,
  });

  registerSocketHandlers(io);
  startCleanupScheduler();

  httpServer.listen(port, hostname, () => {
    console.log(`> Pact (Пакт) server ready on http://${hostname}:${port}`);
  });
});
