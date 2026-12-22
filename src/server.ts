import { Server } from "http";
import app from "./app";
import { env } from "./app/config/env";
import { prisma } from "./app/lib/prisma";
import { startEditorialScheduler } from "./app/utils/scheduler";

let server: Server;

const bootstrap = async () => {
  try {
    await prisma.$connect();
    startEditorialScheduler();
    server = app.listen(env.PORT, () => {
      console.log(`STNN reports server running on http://localhost:${env.PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
};

const handleExit = async () => {
  if (server) {
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  } else {
    await prisma.$disconnect();
    process.exit(0);
  }
};

process.on("SIGTERM", handleExit);
process.on("SIGINT", handleExit);

bootstrap();
