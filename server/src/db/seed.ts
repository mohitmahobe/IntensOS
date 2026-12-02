import { connectDatabase, disconnectDatabase } from './connection.js';
import { ensureSeeded } from './seedData.js';
import { logger } from '../config/logger.js';

async function runSeed() {
  const force = process.argv.includes('--force');
  try {
    await connectDatabase();
    const res = await ensureSeeded(force);
    logger.info('Seed script complete', res);
    await disconnectDatabase();
    process.exit(0);
  } catch (err) {
    logger.error('Seed script failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    await disconnectDatabase();
    process.exit(1);
  }
}

runSeed();
