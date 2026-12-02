import http from 'node:http';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './db/connection.js';
import { ensureSeeded } from './db/seedData.js';
import { initSocketServer } from './realtime/socket.js';

async function start() {
  await connectDatabase();
  await ensureSeeded(false);

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocketServer(httpServer);

  httpServer.listen(env.PORT, () => {
    logger.info(`IntentOS API server listening on http://localhost:${env.PORT}`);
  });

  const shutdown = async () => {
    logger.info('Shutting down IntentOS server...');
    httpServer.close();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  logger.error('Failed to start IntentOS server', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
