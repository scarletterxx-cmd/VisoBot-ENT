import { MongoClient } from 'mongodb';
import { env } from '../config/env.js';
import { createDatabase } from '../db/database.js';
import { MongoRepository } from '../db/mongoRepository.js';
import { SqliteRepository } from '../db/sqliteRepository.js';
import { logger } from '../utils/logger.js';

async function migrate(): Promise<void> {
  if (!env.MONGODB_URI) {
    throw new Error('MONGODB_URI is required in .env to migrate SQLite data to MongoDB.');
  }

  const sqliteDb = createDatabase(env.DATABASE_PATH);
  const sqliteRepo = new SqliteRepository(sqliteDb);
  const mongoRepo = await MongoRepository.connect(env.MONGODB_URI, env.MONGODB_DB_NAME);
  const mongoClient = new MongoClient(env.MONGODB_URI);
  await mongoClient.connect();
  const mongoDb = mongoClient.db(env.MONGODB_DB_NAME);

  try {
    const settingsList = await sqliteRepo.getAllGuildSettings();
    for (const settings of settingsList) {
      await mongoRepo.upsertGuildSettings(settings, Date.now());
    }

    const rooms = await sqliteRepo.getAllRooms();
    for (const room of rooms) {
      await mongoDb
        .collection('private_rooms')
        .updateOne({ channelId: room.channelId }, { $set: room }, { upsert: true });
    }

    const users = sqliteDb.prepare('SELECT * FROM users').all() as Array<{
      guild_id: string;
      user_id: string;
      rep_count: number;
      viso_points: number;
      streak_count: number;
      best_streak: number;
      last_daily_day: string | null;
      last_rep_given_at: number | null;
      created_at: number;
      updated_at: number;
    }>;

    for (const u of users) {
      await mongoDb.collection('users').updateOne(
        { guildId: u.guild_id, userId: u.user_id },
        {
          $set: {
            guildId: u.guild_id,
            userId: u.user_id,
            repCount: u.rep_count,
            visoPoints: u.viso_points,
            streakCount: u.streak_count,
            bestStreak: u.best_streak,
            lastDailyDay: u.last_daily_day,
            lastRepGivenAt: u.last_rep_given_at,
            createdAt: u.created_at,
            updatedAt: u.updated_at,
          },
        },
        { upsert: true },
      );
    }

    for (const settings of settingsList) {
      const items = await sqliteRepo.getShopItems(settings.guildId, true);
      if (items.length > 0) {
        await mongoRepo.seedShopItems(items);
        for (const item of items) {
          await mongoRepo.upsertShopItem(item);
        }
      }
    }

    const purchases = sqliteDb
      .prepare('SELECT * FROM user_purchases WHERE active = 1')
      .all() as Array<{
      guild_id: string;
      user_id: string;
      item_key: string;
      category: 'color' | 'special_role' | 'chat_perm';
      role_id: string | null;
      channel_id: string | null;
      perm_key: 'attach_files' | 'external_stickers' | null;
      expires_at: number | null;
      auto_renew?: number;
      expiry_warned_at?: number | null;
      created_at: number;
    }>;

    for (const p of purchases) {
      const existing = await mongoRepo.getActivePurchaseByItem(p.guild_id, p.user_id, p.item_key);
      if (!existing) {
        await mongoRepo.createPurchase({
          guildId: p.guild_id,
          userId: p.user_id,
          itemKey: p.item_key,
          category: p.category,
          roleId: p.role_id,
          channelId: p.channel_id,
          permKey: p.perm_key,
          expiresAt: p.expires_at,
          active: true,
          autoRenew: (p.auto_renew ?? 0) === 1,
          expiryWarnedAt: p.expiry_warned_at ?? null,
          createdAt: p.created_at,
        });
      }
    }

    logger.info(
      {
        guildSettings: settingsList.length,
        users: users.length,
        privateRooms: rooms.length,
        activePurchases: purchases.length,
      },
      'SQLite data migrated to MongoDB successfully',
    );
  } finally {
    await mongoClient.close();
    await mongoRepo.close();
    await sqliteRepo.close();
  }
}

migrate().catch((err: unknown) => {
  logger.fatal({ err }, 'SQLite to MongoDB migration failed');
  process.exit(1);
});
