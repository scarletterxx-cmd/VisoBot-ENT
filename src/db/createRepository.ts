import { logger } from '../utils/logger.js';
import { createDatabase } from './database.js';
import { MongoRepository } from './mongoRepository.js';
import type { BotRepository } from './repository.js';
import { SqliteRepository } from './sqliteRepository.js';

export async function createBotRepository(config: {
  mongoUri?: string;
  mongoDbName: string;
  sqlitePath: string;
}): Promise<{ repository: BotRepository; backend: 'mongodb' | 'sqlite' }> {
  if (config.mongoUri) {
    const repo = await MongoRepository.connect(config.mongoUri, config.mongoDbName);
    logger.info({ dbName: config.mongoDbName }, 'Connected to MongoDB repository');
    return { repository: repo, backend: 'mongodb' };
  }

  const db = createDatabase(config.sqlitePath);
  logger.info({ path: config.sqlitePath }, 'Using local SQLite repository');
  return { repository: new SqliteRepository(db), backend: 'sqlite' };
}
