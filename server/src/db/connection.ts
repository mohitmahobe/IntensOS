import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import path from 'node:path';
import fs from 'node:fs';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

let memoryServer: MongoMemoryServer | null = null;
let connectionMode: 'external' | 'memory-server' = 'external';

export function getConnectionStatus() {
  const readyState = mongoose.connection.readyState;
  const states: Record<number, string> = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  return {
    status: states[readyState] ?? 'unknown',
    mode: connectionMode,
    host: mongoose.connection.host || 'localhost',
    database: mongoose.connection.name || 'intentos',
  };
}

export async function connectDatabase(): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }

  const shouldForceMemory = env.USE_MEMORY_DB === 'true' || env.NODE_ENV === 'test';

  if (!shouldForceMemory) {
    try {
      await mongoose.connect(env.MONGODB_URI, {
        serverSelectionTimeoutMS: 2500,
      });
      connectionMode = 'external';
      logger.info('Connected to MongoDB', { uri: env.MONGODB_URI.replace(/\/\/.*@/, '//***@') });
      return;
    } catch (error) {
      if (env.USE_MEMORY_DB === 'false') {
        throw error;
      }
      logger.warn('External MongoDB unavailable; starting embedded MongoDB instance', {
        reason: error instanceof Error ? error.message : String(error),
      });
    }
  }

  const dbPath =
    env.NODE_ENV === 'test'
      ? undefined
      : path.resolve(process.cwd(), '../.mongodb-data');

  if (dbPath) {
    fs.mkdirSync(dbPath, { recursive: true });
    memoryServer = await MongoMemoryServer.create({
      instance: {
        dbPath,
        storageEngine: 'wiredTiger',
      },
    });
  } else {
    memoryServer = await MongoMemoryServer.create();
  }

  const uri = memoryServer.getUri('intentos');
  await mongoose.connect(uri);
  connectionMode = 'memory-server';
  logger.info('Connected to embedded MongoDB server', { persistent: Boolean(dbPath) });
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServer) {
    await memoryServer.stop();
    memoryServer = null;
  }
}
