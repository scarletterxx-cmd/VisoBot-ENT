import { MongoClient, ObjectId, type Collection, type Db } from 'mongodb';
import type { RepTagKey } from '../config/economy.js';
import type { BotRepository } from './repository.js';
import type {
  BlindBuddyConfig,
  BlindBuddyWeekState,
  ClaimDailyOutcome,
  GazetteArchivedEdition,
  GazetteConfig,
  GazettePairMetrics,
  GazetteUserMetrics,
  GiveRepResult,
  GuildSettings,
  LeaderboardCategory,
  LeaderboardEntry,
  PointTransactionEntry,
  PrivateRoom,
  RecordVoiceActivityResult,
  RepLogEntry,
  RepSource,
  RoomPreset,
  ShopItem,
  SpendPointsResult,
  StarboardEntry,
  UserProfile,
  UserPurchase,
  VibeCheckConfig,
  VibeCheckDayState,
  WeeklyCategory,
  WeeklyUserStats,
  WordleConfig,
  WordlePlay,
} from './types.js';

interface UserDoc extends UserProfile {
  createdAt: number;
  updatedAt: number;
}

interface RepLogDoc extends RepLogEntry {
  guildId: string;
}

interface PointTransactionDoc extends PointTransactionEntry {
  guildId: string;
  userId: string;
}

interface GuildSettingsDoc extends GuildSettings {
  updatedAt: number;
}

interface UserPurchaseDoc extends Omit<UserPurchase, 'id'> {
  _id?: ObjectId;
}

export class MongoRepository implements BotRepository {
  private readonly client: MongoClient;
  private readonly db: Db;

  private readonly users: Collection<UserDoc>;
  private readonly repLogs: Collection<RepLogDoc>;
  private readonly pointTransactions: Collection<PointTransactionDoc>;
  private readonly guildSettings: Collection<GuildSettingsDoc>;
  private readonly privateRooms: Collection<PrivateRoom>;
  private readonly shopItems: Collection<ShopItem>;
  private readonly userPurchases: Collection<UserPurchaseDoc>;
  private readonly starboardEntries: Collection<StarboardEntry>;
  private readonly weeklyStats: Collection<WeeklyUserStats>;
  private readonly gazetteConfigs: Collection<GazetteConfig>;
  private readonly gazetteMetrics: Collection<GazetteUserMetrics>;
  private readonly gazettePairs: Collection<GazettePairMetrics>;
  private readonly gazetteEditions: Collection<GazetteArchivedEdition>;
  private readonly blindBuddyConfigs: Collection<BlindBuddyConfig>;
  private readonly blindBuddyWeeks: Collection<BlindBuddyWeekState>;
  private readonly vibeCheckConfigs: Collection<VibeCheckConfig>;
  private readonly vibeCheckDays: Collection<VibeCheckDayState>;
  private readonly wordleConfigs: Collection<WordleConfig>;
  private readonly wordlePlays: Collection<WordlePlay>;

  private constructor(client: MongoClient, dbName: string) {
    this.client = client;
    this.db = client.db(dbName);
    this.users = this.db.collection<UserDoc>('users');
    this.repLogs = this.db.collection<RepLogDoc>('rep_logs');
    this.pointTransactions = this.db.collection<PointTransactionDoc>('point_transactions');
    this.guildSettings = this.db.collection<GuildSettingsDoc>('guild_settings');
    this.privateRooms = this.db.collection<PrivateRoom>('private_rooms');
    this.shopItems = this.db.collection<ShopItem>('shop_items');
    this.userPurchases = this.db.collection<UserPurchaseDoc>('user_purchases');
    this.starboardEntries = this.db.collection<StarboardEntry>('starboard_entries');
    this.weeklyStats = this.db.collection<WeeklyUserStats>('weekly_stats');
    this.gazetteConfigs = this.db.collection<GazetteConfig>('gazette_configs');
    this.gazetteMetrics = this.db.collection<GazetteUserMetrics>('gazette_weekly_metrics');
    this.gazettePairs = this.db.collection<GazettePairMetrics>('gazette_weekly_pairs');
    this.gazetteEditions = this.db.collection<GazetteArchivedEdition>('gazette_editions');
    this.blindBuddyConfigs = this.db.collection<BlindBuddyConfig>('blind_buddy_configs');
    this.blindBuddyWeeks = this.db.collection<BlindBuddyWeekState>('blind_buddy_weeks');
    this.vibeCheckConfigs = this.db.collection<VibeCheckConfig>('vibe_check_configs');
    this.vibeCheckDays = this.db.collection<VibeCheckDayState>('vibe_check_days');
    this.wordleConfigs = this.db.collection<WordleConfig>('wordle_configs');
    this.wordlePlays = this.db.collection<WordlePlay>('wordle_plays');
  }

  static async connect(uri: string, dbName: string): Promise<MongoRepository> {
    const client = new MongoClient(uri);
    await client.connect();
    const repo = new MongoRepository(client, dbName);
    await repo.ensureIndexes();
    return repo;
  }

  private async ensureIndexes(): Promise<void> {
    await Promise.all([
      this.users.createIndex({ guildId: 1, userId: 1 }, { unique: true }),
      this.repLogs.createIndex({ guildId: 1, toUserId: 1, createdAt: -1 }),
      this.repLogs.createIndex({ guildId: 1, fromUserId: 1, toUserId: 1, createdAt: -1 }),
      this.pointTransactions.createIndex({ guildId: 1, userId: 1, createdAt: -1 }),
      this.guildSettings.createIndex({ guildId: 1 }, { unique: true }),
      this.privateRooms.createIndex({ channelId: 1 }, { unique: true }),
      this.privateRooms.createIndex({ guildId: 1, ownerId: 1 }, { unique: true }),
      this.privateRooms.createIndex({ guildId: 1, moderatorUserIds: 1 }),
      this.privateRooms.createIndex({ guildId: 1, expiresAt: 1 }),
      this.shopItems.createIndex({ guildId: 1, itemKey: 1 }, { unique: true }),
      this.userPurchases.createIndex({ guildId: 1, userId: 1, active: 1 }),
      this.userPurchases.createIndex({ active: 1, expiresAt: 1 }),
      this.starboardEntries.createIndex({ guildId: 1, sourceMessageId: 1 }, { unique: true }),
      this.weeklyStats.createIndex({ guildId: 1, weekKey: 1, userId: 1 }, { unique: true }),
      this.weeklyStats.createIndex({ guildId: 1, weekKey: 1 }),
      this.gazetteConfigs.createIndex({ guildId: 1 }, { unique: true }),
      this.gazetteMetrics.createIndex({ guildId: 1, weekKey: 1, userId: 1 }, { unique: true }),
      this.gazetteMetrics.createIndex({ guildId: 1, weekKey: 1 }),
      this.gazettePairs.createIndex(
        { guildId: 1, weekKey: 1, userA: 1, userB: 1 },
        { unique: true },
      ),
      this.gazettePairs.createIndex({ guildId: 1, weekKey: 1, score: -1 }),
      this.gazetteEditions.createIndex({ guildId: 1, issueNumber: 1 }, { unique: true }),
      this.blindBuddyConfigs.createIndex({ guildId: 1 }, { unique: true }),
      this.blindBuddyWeeks.createIndex({ guildId: 1, weekKey: 1 }, { unique: true }),
      this.vibeCheckConfigs.createIndex({ guildId: 1 }, { unique: true }),
      this.vibeCheckDays.createIndex({ guildId: 1, dayKey: 1 }, { unique: true }),
      this.wordleConfigs.createIndex({ guildId: 1 }, { unique: true }),
      this.wordlePlays.createIndex({ guildId: 1, dayKey: 1, userId: 1 }, { unique: true }),
      this.wordlePlays.createIndex({ guildId: 1, userId: 1, dayKey: -1 }),
    ]);
  }

  private async ensureUserDoc(
    guildId: string,
    userId: string,
    timestamp: number,
  ): Promise<UserDoc> {
    const doc = await this.users.findOneAndUpdate(
      { guildId, userId },
      {
        $setOnInsert: {
          guildId,
          userId,
          repCount: 0,
          visoPoints: 0,
          streakCount: 0,
          bestStreak: 0,
          lastDailyDay: null,
          lastRepGivenAt: null,
          voiceMinutes: 0,
          voiceProgressMinutes: 0,
          repCardMessage: null,
          repCardImageUrl: null,
          repCardImageData: null,
          repCardColorHex: null,
          dailyReminderOptIn: false,
          lastDailyReminderDay: null,
          roomPreset: null,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      },
      { upsert: true, returnDocument: 'after' },
    );
    return doc!;
  }

  private stripUser(doc: UserDoc): UserProfile {
    return {
      guildId: doc.guildId,
      userId: doc.userId,
      repCount: doc.repCount,
      visoPoints: doc.visoPoints,
      streakCount: doc.streakCount,
      bestStreak: doc.bestStreak,
      lastDailyDay: doc.lastDailyDay ?? null,
      lastRepGivenAt: doc.lastRepGivenAt ?? null,
      voiceMinutes: doc.voiceMinutes ?? 0,
      voiceProgressMinutes: doc.voiceProgressMinutes ?? 0,
      repCardMessage: doc.repCardMessage ?? null,
      repCardImageUrl: doc.repCardImageUrl ?? null,
      repCardImageData: doc.repCardImageData ?? null,
      repCardColorHex: doc.repCardColorHex ?? null,
      dailyReminderOptIn: Boolean(doc.dailyReminderOptIn),
      lastDailyReminderDay: doc.lastDailyReminderDay ?? null,
      roomPreset: doc.roomPreset ?? null,
    };
  }

  private mapPurchaseDoc(doc: UserPurchaseDoc & { _id: ObjectId }): UserPurchase {
    return {
      id: doc._id.toHexString(),
      guildId: doc.guildId,
      userId: doc.userId,
      itemKey: doc.itemKey,
      category: doc.category,
      roleId: doc.roleId,
      channelId: doc.channelId,
      permKey: doc.permKey,
      expiresAt: doc.expiresAt,
      active: doc.active,
      autoRenew: Boolean(doc.autoRenew),
      expiryWarnedAt: doc.expiryWarnedAt ?? null,
      createdAt: doc.createdAt,
    };
  }

  async getGuildSettings(guildId: string): Promise<GuildSettings | null> {
    const doc = await this.guildSettings.findOne(
      { guildId },
      { projection: { _id: 0, updatedAt: 0 } },
    );
    return doc ?? null;
  }

  async getAllGuildSettings(): Promise<GuildSettings[]> {
    return this.guildSettings.find({}, { projection: { _id: 0, updatedAt: 0 } }).toArray();
  }

  async upsertGuildSettings(settings: GuildSettings, updatedAt: number): Promise<void> {
    await this.guildSettings.updateOne(
      { guildId: settings.guildId },
      { $set: { ...settings, updatedAt } },
      { upsert: true },
    );
  }

  async getUser(guildId: string, userId: string): Promise<UserProfile | null> {
    const doc = await this.users.findOne({ guildId, userId });
    return doc ? this.stripUser(doc) : null;
  }

  async updateRepCard(
    guildId: string,
    userId: string,
    patch: {
      repCardMessage?: string | null;
      repCardImageUrl?: string | null;
      repCardImageData?: string | null;
      repCardColorHex?: string | null;
    },
    timestamp: number,
  ): Promise<UserProfile> {
    await this.ensureUserDoc(guildId, userId, timestamp);
    const setFields: Partial<UserDoc> = { updatedAt: timestamp };
    if (patch.repCardMessage !== undefined) setFields.repCardMessage = patch.repCardMessage;
    if (patch.repCardImageUrl !== undefined) setFields.repCardImageUrl = patch.repCardImageUrl;
    if (patch.repCardImageData !== undefined) setFields.repCardImageData = patch.repCardImageData;
    if (patch.repCardColorHex !== undefined) setFields.repCardColorHex = patch.repCardColorHex;

    const updated = await this.users.findOneAndUpdate(
      { guildId, userId },
      { $set: setFields },
      { returnDocument: 'after' },
    );

    return this.stripUser(updated!);
  }

  async updateUserPreferences(
    guildId: string,
    userId: string,
    patch: {
      dailyReminderOptIn?: boolean;
      lastDailyReminderDay?: string | null;
      roomPreset?: RoomPreset | null;
    },
    timestamp: number,
  ): Promise<UserProfile> {
    await this.ensureUserDoc(guildId, userId, timestamp);
    const setFields: Partial<UserDoc> = { updatedAt: timestamp };
    if (patch.dailyReminderOptIn !== undefined) {
      setFields.dailyReminderOptIn = patch.dailyReminderOptIn;
    }
    if (patch.lastDailyReminderDay !== undefined) {
      setFields.lastDailyReminderDay = patch.lastDailyReminderDay;
    }
    if (patch.roomPreset !== undefined) {
      setFields.roomPreset = patch.roomPreset;
    }

    const updated = await this.users.findOneAndUpdate(
      { guildId, userId },
      { $set: setFields },
      { returnDocument: 'after' },
    );
    return this.stripUser(updated!);
  }

  async getDailyReminderCandidates(today: string, minStreak: number): Promise<UserProfile[]> {
    const docs = await this.users
      .find({
        dailyReminderOptIn: true,
        streakCount: { $gte: minStreak },
        lastDailyDay: { $ne: today },
        lastDailyReminderDay: { $ne: today },
      })
      .toArray();
    return docs.map((d) => this.stripUser(d));
  }

  async recordVoiceMinutes(params: {
    guildId: string;
    userId: string;
    minutes: number;
    intervalMinutes: number;
    rewardPoints: number;
    timestamp: number;
  }): Promise<RecordVoiceActivityResult> {
    const { guildId, userId, minutes, intervalMinutes, rewardPoints, timestamp } = params;
    const current = await this.ensureUserDoc(guildId, userId, timestamp);
    const safeInterval = Math.max(1, intervalMinutes);
    const currentVoiceMinutes = current.voiceMinutes ?? 0;
    const currentProgress = current.voiceProgressMinutes ?? 0;

    const accumulated = currentProgress + minutes;
    const cycles = Math.floor(accumulated / safeInterval);
    const nextProgress = accumulated % safeInterval;
    const awardedPoints = cycles * Math.max(0, rewardPoints);

    const updated = await this.users.findOneAndUpdate(
      { guildId, userId },
      {
        $set: {
          voiceMinutes: currentVoiceMinutes + minutes,
          voiceProgressMinutes: nextProgress,
          updatedAt: timestamp,
        },
        ...(awardedPoints > 0 ? { $inc: { visoPoints: awardedPoints } } : {}),
      },
      { returnDocument: 'after' },
    );

    if (awardedPoints > 0) {
      await this.pointTransactions.insertOne({
        guildId,
        userId,
        amount: awardedPoints,
        reason: 'voice_activity',
        createdAt: timestamp,
      });
    }

    return {
      voiceMinutes: updated?.voiceMinutes ?? currentVoiceMinutes + minutes,
      voiceProgressMinutes: updated?.voiceProgressMinutes ?? nextProgress,
      awardedPoints,
      totalVisoPoints: updated?.visoPoints ?? current.visoPoints + awardedPoints,
    };
  }

  async getRecentRepLogs(guildId: string, userId: string, limit: number): Promise<RepLogEntry[]> {
    return this.repLogs
      .find({ guildId, toUserId: userId }, { projection: { _id: 0, guildId: 0 } })
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();
  }

  async getRepTagCounts(
    guildId: string,
    userId: string,
  ): Promise<Partial<Record<RepTagKey, number>>> {
    const rows = await this.repLogs
      .aggregate<{ _id: RepTagKey; cnt: number }>([
        { $match: { guildId, toUserId: userId, tag: { $ne: null } } },
        { $group: { _id: '$tag', cnt: { $sum: 1 } } },
      ])
      .toArray();

    const counts: Partial<Record<RepTagKey, number>> = {};
    for (const row of rows) {
      counts[row._id] = row.cnt;
    }
    return counts;
  }

  async getRecentPointTransactions(
    guildId: string,
    userId: string,
    limit: number,
  ): Promise<PointTransactionEntry[]> {
    return this.pointTransactions
      .find({ guildId, userId }, { projection: { _id: 0, guildId: 0, userId: 0 } })
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();
  }

  async getLeaderboard(
    guildId: string,
    category: LeaderboardCategory,
    limit: number,
  ): Promise<LeaderboardEntry[]> {
    const sort: Record<string, 1 | -1> =
      category === 'rep'
        ? { repCount: -1, visoPoints: -1 }
        : category === 'visopuan'
          ? { visoPoints: -1, repCount: -1 }
          : category === 'ses'
            ? { voiceMinutes: -1, visoPoints: -1 }
            : { streakCount: -1, bestStreak: -1 };

    const docs = await this.users
      .find(
        { guildId },
        {
          projection: {
            _id: 0,
            userId: 1,
            repCount: 1,
            visoPoints: 1,
            streakCount: 1,
            bestStreak: 1,
            voiceMinutes: 1,
          },
        },
      )
      .sort(sort)
      .limit(limit)
      .toArray();

    return docs.map((doc) => ({
      userId: doc.userId,
      repCount: doc.repCount ?? 0,
      visoPoints: doc.visoPoints ?? 0,
      streakCount: doc.streakCount ?? 0,
      bestStreak: doc.bestStreak ?? 0,
      voiceMinutes: doc.voiceMinutes ?? 0,
    }));
  }

  async giveRepAtomic(params: {
    guildId: string;
    fromUserId: string;
    toUserId: string;
    reason: string | null;
    tag: RepTagKey | null;
    source: RepSource;
    giverCooldownMs: number;
    targetCooldownMs: number;
    rewardPoints: number;
    timestamp: number;
  }): Promise<GiveRepResult> {
    const {
      guildId,
      fromUserId,
      toUserId,
      reason,
      tag,
      source,
      giverCooldownMs,
      targetCooldownMs,
      rewardPoints,
      timestamp,
    } = params;

    const giver = await this.ensureUserDoc(guildId, fromUserId, timestamp);

    if (giver.lastRepGivenAt !== null) {
      const elapsed = timestamp - giver.lastRepGivenAt;
      if (elapsed < giverCooldownMs) {
        return {
          ok: false,
          code: 'GIVER_COOLDOWN',
          remainingMs: giverCooldownMs - elapsed,
        };
      }
    }

    const lastPair = await this.repLogs.findOne(
      { guildId, fromUserId, toUserId },
      { sort: { createdAt: -1 } },
    );

    if (lastPair) {
      const pairElapsed = timestamp - lastPair.createdAt;
      if (pairElapsed < targetCooldownMs) {
        return {
          ok: false,
          code: 'TARGET_COOLDOWN',
          remainingMs: targetCooldownMs - pairElapsed,
        };
      }
    }

    // Atomically claim giver cooldown slot to prevent concurrent double-rep race
    const cutoff = timestamp - giverCooldownMs;
    const claimedGiver = await this.users.findOneAndUpdate(
      {
        guildId,
        userId: fromUserId,
        $or: [{ lastRepGivenAt: null }, { lastRepGivenAt: { $lte: cutoff } }],
      },
      { $set: { lastRepGivenAt: timestamp, updatedAt: timestamp } },
      { returnDocument: 'after' },
    );

    if (!claimedGiver) {
      const latestGiver = await this.ensureUserDoc(guildId, fromUserId, timestamp);
      const elapsed = timestamp - (latestGiver.lastRepGivenAt ?? timestamp);
      return {
        ok: false,
        code: 'GIVER_COOLDOWN',
        remainingMs: Math.max(1, giverCooldownMs - elapsed),
      };
    }

    await this.ensureUserDoc(guildId, toUserId, timestamp);
    const updatedTarget = await this.users.findOneAndUpdate(
      { guildId, userId: toUserId },
      {
        $inc: { repCount: 1, visoPoints: rewardPoints },
        $set: { updatedAt: timestamp },
      },
      { returnDocument: 'after' },
    );

    await this.repLogs.insertOne({
      guildId,
      fromUserId,
      toUserId,
      reason,
      tag,
      source,
      createdAt: timestamp,
    });

    if (rewardPoints > 0) {
      await this.pointTransactions.insertOne({
        guildId,
        userId: toUserId,
        amount: rewardPoints,
        reason: `rep_received:${fromUserId}`,
        createdAt: timestamp,
      });
    }

    return {
      ok: true,
      awardedPoints: rewardPoints,
      recipientRepCount: updatedTarget?.repCount ?? 1,
      recipientVisoPoints: updatedTarget?.visoPoints ?? rewardPoints,
      reason,
      tag,
    };
  }

  async claimDailyAtomic(params: {
    guildId: string;
    userId: string;
    today: string;
    yesterday: string;
    basePoints: number;
    streakBonusPerDay: number;
    maxStreakBonus: number;
    milestoneIntervalDays: number;
    milestoneBonusPoints: number;
    timestamp: number;
  }): Promise<ClaimDailyOutcome> {
    const {
      guildId,
      userId,
      today,
      yesterday,
      basePoints,
      streakBonusPerDay,
      maxStreakBonus,
      milestoneIntervalDays,
      milestoneBonusPoints,
      timestamp,
    } = params;

    const user = await this.ensureUserDoc(guildId, userId, timestamp);
    if (user.lastDailyDay === today) {
      return {
        ok: false,
        code: 'ALREADY_CLAIMED',
        streakCount: user.streakCount,
      };
    }

    const newStreak = user.lastDailyDay === yesterday ? user.streakCount + 1 : 1;
    const bestStreak = Math.max(user.bestStreak, newStreak);
    const streakBonus = Math.min(maxStreakBonus, (newStreak - 1) * streakBonusPerDay);
    const milestoneBonus =
      newStreak > 0 && newStreak % milestoneIntervalDays === 0 ? milestoneBonusPoints : 0;
    const totalAwarded = basePoints + streakBonus + milestoneBonus;

    const updated = await this.users.findOneAndUpdate(
      { guildId, userId, lastDailyDay: user.lastDailyDay },
      {
        $inc: { visoPoints: totalAwarded },
        $set: {
          streakCount: newStreak,
          bestStreak,
          lastDailyDay: today,
          updatedAt: timestamp,
        },
      },
      { returnDocument: 'after' },
    );

    if (!updated) {
      const latest = await this.ensureUserDoc(guildId, userId, timestamp);
      return {
        ok: false,
        code: 'ALREADY_CLAIMED',
        streakCount: latest.streakCount,
      };
    }

    await this.pointTransactions.insertOne({
      guildId,
      userId,
      amount: totalAwarded,
      reason: `daily_streak:${newStreak}`,
      createdAt: timestamp,
    });

    return {
      ok: true,
      basePoints,
      streakBonus,
      milestoneBonus,
      totalAwarded,
      newStreak,
      bestStreak,
      totalVisoPoints: updated.visoPoints,
    };
  }

  async addVisoPoints(
    guildId: string,
    userId: string,
    amount: number,
    reason: string,
    timestamp: number,
  ): Promise<number> {
    await this.ensureUserDoc(guildId, userId, timestamp);
    const updated = await this.users.findOneAndUpdate(
      { guildId, userId },
      { $inc: { visoPoints: amount }, $set: { updatedAt: timestamp } },
      { returnDocument: 'after' },
    );
    await this.pointTransactions.insertOne({
      guildId,
      userId,
      amount,
      reason,
      createdAt: timestamp,
    });
    return updated?.visoPoints ?? amount;
  }

  async spendVisoPoints(
    guildId: string,
    userId: string,
    amount: number,
    reason: string,
    timestamp: number,
  ): Promise<SpendPointsResult> {
    await this.ensureUserDoc(guildId, userId, timestamp);
    const updated = await this.users.findOneAndUpdate(
      { guildId, userId, visoPoints: { $gte: amount } },
      { $inc: { visoPoints: -amount }, $set: { updatedAt: timestamp } },
      { returnDocument: 'after' },
    );

    if (!updated) {
      const current = await this.ensureUserDoc(guildId, userId, timestamp);
      return {
        ok: false,
        code: 'INSUFFICIENT_POINTS',
        currentBalance: current.visoPoints,
        required: amount,
      };
    }

    await this.pointTransactions.insertOne({
      guildId,
      userId,
      amount: -amount,
      reason,
      createdAt: timestamp,
    });

    return { ok: true, newBalance: updated.visoPoints };
  }

  async adjustTestStats(
    guildId: string,
    userId: string,
    delta: { repDelta?: number; pointsDelta?: number },
    timestamp: number,
  ): Promise<UserProfile> {
    const user = await this.ensureUserDoc(guildId, userId, timestamp);
    const nextRep = Math.max(0, user.repCount + (delta.repDelta ?? 0));
    const nextPoints = Math.max(0, user.visoPoints + (delta.pointsDelta ?? 0));

    const updated = await this.users.findOneAndUpdate(
      { guildId, userId },
      { $set: { repCount: nextRep, visoPoints: nextPoints, updatedAt: timestamp } },
      { returnDocument: 'after' },
    );

    if (delta.pointsDelta && delta.pointsDelta !== 0) {
      await this.pointTransactions.insertOne({
        guildId,
        userId,
        amount: delta.pointsDelta,
        reason: 'dev_test',
        createdAt: timestamp,
      });
    }

    return this.stripUser(updated ?? user);
  }

  async resetDailyForTest(guildId: string, userId: string, timestamp: number): Promise<void> {
    await this.ensureUserDoc(guildId, userId, timestamp);
    await this.users.updateOne(
      { guildId, userId },
      { $set: { lastDailyDay: null, updatedAt: timestamp } },
    );
  }

  private normalizeRoom(doc: PrivateRoom): PrivateRoom {
    return {
      ...doc,
      bannedUserIds: Array.isArray(doc.bannedUserIds) ? doc.bannedUserIds : [],
      allowedUserIds: Array.isArray(doc.allowedUserIds) ? doc.allowedUserIds : [],
      moderatorUserIds: Array.isArray(doc.moderatorUserIds) ? doc.moderatorUserIds : [],
      expiryWarned: Boolean(doc.expiryWarned),
    };
  }

  async getRoomByChannel(channelId: string): Promise<PrivateRoom | null> {
    const doc = await this.privateRooms.findOne({ channelId }, { projection: { _id: 0 } });
    return doc ? this.normalizeRoom(doc) : null;
  }

  async getRoomByOwner(guildId: string, ownerId: string): Promise<PrivateRoom | null> {
    const doc = await this.privateRooms.findOne({ guildId, ownerId }, { projection: { _id: 0 } });
    return doc ? this.normalizeRoom(doc) : null;
  }

  async getRoomsByModerator(guildId: string, userId: string): Promise<PrivateRoom[]> {
    const docs = await this.privateRooms
      .find({ guildId, moderatorUserIds: userId }, { projection: { _id: 0 } })
      .sort({ expiresAt: 1 })
      .toArray();
    return docs.map((d) => this.normalizeRoom(d));
  }

  async getAllRooms(): Promise<PrivateRoom[]> {
    const docs = await this.privateRooms
      .find({}, { projection: { _id: 0 } })
      .sort({ expiresAt: 1 })
      .toArray();
    return docs.map((d) => this.normalizeRoom(d));
  }

  async insertRoom(room: PrivateRoom): Promise<void> {
    await this.privateRooms.insertOne({ ...room });
  }

  async updateRoom(room: PrivateRoom): Promise<void> {
    await this.privateRooms.updateOne({ channelId: room.channelId }, { $set: { ...room } });
  }

  async deleteRoomRecord(channelId: string): Promise<void> {
    await this.privateRooms.deleteOne({ channelId });
  }

  async seedShopItems(items: ShopItem[]): Promise<void> {
    if (items.length === 0) return;
    await this.shopItems.bulkWrite(
      items.map((item) => ({
        updateOne: {
          filter: { guildId: item.guildId, itemKey: item.itemKey },
          update: { $setOnInsert: item },
          upsert: true,
        },
      })),
    );
  }

  async upsertShopItem(item: ShopItem): Promise<void> {
    await this.shopItems.updateOne(
      { guildId: item.guildId, itemKey: item.itemKey },
      { $set: item },
      { upsert: true },
    );
  }

  async getShopItems(guildId: string, includeDisabled: boolean): Promise<ShopItem[]> {
    const filter = includeDisabled ? { guildId } : { guildId, enabled: true };
    return this.shopItems
      .find(filter, { projection: { _id: 0 } })
      .sort({ sortOrder: 1, name: 1 })
      .toArray();
  }

  async getShopItem(guildId: string, itemKey: string): Promise<ShopItem | null> {
    const doc = await this.shopItems.findOne({ guildId, itemKey }, { projection: { _id: 0 } });
    return doc ?? null;
  }

  async getActivePurchases(guildId: string, userId: string): Promise<UserPurchase[]> {
    const docs = await this.userPurchases
      .find({ guildId, userId, active: true })
      .sort({ createdAt: -1 })
      .toArray();
    return docs.map((d) => this.mapPurchaseDoc(d as UserPurchaseDoc & { _id: ObjectId }));
  }

  async getActivePurchaseByItem(
    guildId: string,
    userId: string,
    itemKey: string,
  ): Promise<UserPurchase | null> {
    const doc = await this.userPurchases.findOne(
      { guildId, userId, itemKey, active: true },
      { sort: { createdAt: -1 } },
    );
    return doc ? this.mapPurchaseDoc(doc) : null;
  }

  async getPurchaseById(id: string): Promise<UserPurchase | null> {
    if (!ObjectId.isValid(id)) return null;
    const doc = await this.userPurchases.findOne({ _id: new ObjectId(id) });
    return doc ? this.mapPurchaseDoc(doc) : null;
  }

  async getAllExpirableActivePurchases(): Promise<UserPurchase[]> {
    const docs = await this.userPurchases
      .find({ active: true, expiresAt: { $ne: null } })
      .toArray();
    return docs.map((d) => this.mapPurchaseDoc(d as UserPurchaseDoc & { _id: ObjectId }));
  }

  async createPurchase(purchase: Omit<UserPurchase, 'id'>): Promise<UserPurchase> {
    const res = await this.userPurchases.insertOne({ ...purchase });
    return {
      ...purchase,
      id: res.insertedId.toHexString(),
    };
  }

  async extendPurchase(id: string, expiresAt: number): Promise<void> {
    if (!ObjectId.isValid(id)) return;
    await this.userPurchases.updateOne(
      { _id: new ObjectId(id) },
      { $set: { expiresAt, expiryWarnedAt: null } },
    );
  }

  async updatePurchaseMeta(
    id: string,
    patch: { autoRenew?: boolean; expiryWarnedAt?: number | null },
  ): Promise<void> {
    if (!ObjectId.isValid(id)) return;
    const setFields: Partial<UserPurchaseDoc> = {};
    if (patch.autoRenew !== undefined) setFields.autoRenew = patch.autoRenew;
    if (patch.expiryWarnedAt !== undefined) setFields.expiryWarnedAt = patch.expiryWarnedAt;
    if (Object.keys(setFields).length === 0) return;
    await this.userPurchases.updateOne({ _id: new ObjectId(id) }, { $set: setFields });
  }

  async deactivatePurchase(id: string): Promise<void> {
    if (!ObjectId.isValid(id)) return;
    await this.userPurchases.updateOne({ _id: new ObjectId(id) }, { $set: { active: false } });
  }

  async getStarboardEntry(
    guildId: string,
    sourceMessageId: string,
  ): Promise<StarboardEntry | null> {
    const doc = await this.starboardEntries.findOne(
      { guildId, sourceMessageId },
      { projection: { _id: 0 } },
    );
    return doc ?? null;
  }

  async upsertStarboardEntry(entry: StarboardEntry): Promise<void> {
    await this.starboardEntries.updateOne(
      { guildId: entry.guildId, sourceMessageId: entry.sourceMessageId },
      { $set: { ...entry } },
      { upsert: true },
    );
  }

  async deleteStarboardEntry(guildId: string, sourceMessageId: string): Promise<void> {
    await this.starboardEntries.deleteOne({ guildId, sourceMessageId });
  }

  async incrementWeeklyStat(params: {
    guildId: string;
    weekKey: string;
    userId: string;
    field: WeeklyCategory;
    delta: number;
    timestamp: number;
  }): Promise<void> {
    const { guildId, weekKey, userId, field, delta, timestamp } = params;
    const baseInsert: Record<string, number | string> = {
      guildId,
      weekKey,
      userId,
      messages: 0,
      voiceMinutes: 0,
      repCount: 0,
      eventWins: 0,
    };
    delete baseInsert[field];

    await this.weeklyStats.updateOne(
      { guildId, weekKey, userId },
      {
        $setOnInsert: baseInsert,
        $inc: { [field]: delta },
        $set: { updatedAt: timestamp },
      },
      { upsert: true },
    );
  }

  async getWeeklyTop(
    guildId: string,
    weekKey: string,
    field: WeeklyCategory,
    limit: number,
  ): Promise<WeeklyUserStats[]> {
    const docs = await this.weeklyStats
      .find({ guildId, weekKey, [field]: { $gt: 0 } }, { projection: { _id: 0 } })
      .sort({ [field]: -1, updatedAt: 1 })
      .limit(limit)
      .toArray();

    return docs.map((d) => ({
      guildId: d.guildId,
      weekKey: d.weekKey,
      userId: d.userId,
      messages: d.messages ?? 0,
      voiceMinutes: d.voiceMinutes ?? 0,
      repCount: d.repCount ?? 0,
      eventWins: d.eventWins ?? 0,
      updatedAt: d.updatedAt ?? 0,
    }));
  }

  async getWeeklyUserStats(
    guildId: string,
    weekKey: string,
    userId: string,
  ): Promise<WeeklyUserStats | null> {
    const doc = await this.weeklyStats.findOne(
      { guildId, weekKey, userId },
      { projection: { _id: 0 } },
    );
    if (!doc) return null;
    return {
      guildId: doc.guildId,
      weekKey: doc.weekKey,
      userId: doc.userId,
      messages: doc.messages ?? 0,
      voiceMinutes: doc.voiceMinutes ?? 0,
      repCount: doc.repCount ?? 0,
      eventWins: doc.eventWins ?? 0,
      updatedAt: doc.updatedAt ?? 0,
    };
  }

  async getGazetteConfig(guildId: string): Promise<GazetteConfig | null> {
    const doc = await this.gazetteConfigs.findOne({ guildId }, { projection: { _id: 0 } });
    return doc ?? null;
  }

  async upsertGazetteConfig(config: GazetteConfig): Promise<void> {
    await this.gazetteConfigs.updateOne(
      { guildId: config.guildId },
      { $set: { ...config } },
      { upsert: true },
    );
  }

  async incrementGazetteMetrics(params: {
    guildId: string;
    weekKey: string;
    userId: string;
    messagesDelta?: number;
    charsDelta?: number;
    nightMessagesDelta?: number;
    nightVoiceMinutesDelta?: number;
    voiceSessionMinutes?: number;
    repliesReceivedDelta?: number;
    reactionsGivenDelta?: number;
    starboardDelta?: number;
    repDelta?: number;
    timestamp: number;
  }): Promise<void> {
    const inc: Record<string, number> = {};
    const max: Record<string, number> = {};
    const setOnInsert: Record<string, string | number> = {
      guildId: params.guildId,
      weekKey: params.weekKey,
      userId: params.userId,
      messages: 0,
      totalChars: 0,
      nightMessages: 0,
      nightVoiceMinutes: 0,
      longestVoiceSessionMinutes: 0,
      repliesReceived: 0,
      reactionsGiven: 0,
      starboardCount: 0,
      repCount: 0,
    };

    const applyInc = (field: string, delta?: number): void => {
      if (delta && delta !== 0) {
        inc[field] = delta;
        delete setOnInsert[field];
      }
    };

    applyInc('messages', params.messagesDelta);
    applyInc('totalChars', params.charsDelta);
    applyInc('nightMessages', params.nightMessagesDelta);
    applyInc('nightVoiceMinutes', params.nightVoiceMinutesDelta);
    applyInc('repliesReceived', params.repliesReceivedDelta);
    applyInc('reactionsGiven', params.reactionsGivenDelta);
    applyInc('starboardCount', params.starboardDelta);
    applyInc('repCount', params.repDelta);

    if (params.voiceSessionMinutes && params.voiceSessionMinutes > 0) {
      max.longestVoiceSessionMinutes = params.voiceSessionMinutes;
      delete setOnInsert.longestVoiceSessionMinutes;
    }

    const update: Record<string, unknown> = {
      $setOnInsert: setOnInsert,
      $set: { updatedAt: params.timestamp },
    };
    if (Object.keys(inc).length > 0) update.$inc = inc;
    if (Object.keys(max).length > 0) update.$max = max;

    await this.gazetteMetrics.updateOne(
      { guildId: params.guildId, weekKey: params.weekKey, userId: params.userId },
      update,
      { upsert: true },
    );
  }

  async incrementGazettePair(params: {
    guildId: string;
    weekKey: string;
    userA: string;
    userB: string;
    replyDelta?: number;
    repDelta?: number;
    scoreDelta: number;
    timestamp: number;
  }): Promise<void> {
    const inc: Record<string, number> = { score: params.scoreDelta };
    const setOnInsert: Record<string, string | number> = {
      guildId: params.guildId,
      weekKey: params.weekKey,
      userA: params.userA,
      userB: params.userB,
      replyCount: 0,
      repCount: 0,
    };

    if (params.replyDelta && params.replyDelta !== 0) {
      inc.replyCount = params.replyDelta;
      delete setOnInsert.replyCount;
    }
    if (params.repDelta && params.repDelta !== 0) {
      inc.repCount = params.repDelta;
      delete setOnInsert.repCount;
    }

    await this.gazettePairs.updateOne(
      {
        guildId: params.guildId,
        weekKey: params.weekKey,
        userA: params.userA,
        userB: params.userB,
      },
      {
        $setOnInsert: setOnInsert,
        $inc: inc,
        $set: { updatedAt: params.timestamp },
      },
      { upsert: true },
    );
  }

  async getGazetteWeekMetrics(guildId: string, weekKey: string): Promise<GazetteUserMetrics[]> {
    const docs = await this.gazetteMetrics
      .find({ guildId, weekKey }, { projection: { _id: 0 } })
      .toArray();
    return docs.map((d) => ({
      guildId: d.guildId,
      weekKey: d.weekKey,
      userId: d.userId,
      messages: d.messages ?? 0,
      totalChars: d.totalChars ?? 0,
      nightMessages: d.nightMessages ?? 0,
      nightVoiceMinutes: d.nightVoiceMinutes ?? 0,
      longestVoiceSessionMinutes: d.longestVoiceSessionMinutes ?? 0,
      repliesReceived: d.repliesReceived ?? 0,
      reactionsGiven: d.reactionsGiven ?? 0,
      starboardCount: d.starboardCount ?? 0,
      repCount: d.repCount ?? 0,
      updatedAt: d.updatedAt ?? 0,
    }));
  }

  async getGazetteWeekPairs(
    guildId: string,
    weekKey: string,
    limit: number,
  ): Promise<GazettePairMetrics[]> {
    const docs = await this.gazettePairs
      .find({ guildId, weekKey, score: { $gt: 0 } }, { projection: { _id: 0 } })
      .sort({ score: -1, updatedAt: 1 })
      .limit(limit)
      .toArray();
    return docs.map((d) => ({
      guildId: d.guildId,
      weekKey: d.weekKey,
      userA: d.userA,
      userB: d.userB,
      replyCount: d.replyCount ?? 0,
      repCount: d.repCount ?? 0,
      score: d.score ?? 0,
      updatedAt: d.updatedAt ?? 0,
    }));
  }

  async saveGazetteArchive(edition: GazetteArchivedEdition): Promise<void> {
    await this.gazetteEditions.updateOne(
      { guildId: edition.guildId, issueNumber: edition.issueNumber },
      { $set: { ...edition } },
      { upsert: true },
    );
  }

  async getGazetteArchiveList(guildId: string, limit = 25): Promise<GazetteArchivedEdition[]> {
    return this.gazetteEditions
      .find({ guildId }, { projection: { _id: 0 } })
      .sort({ issueNumber: -1 })
      .limit(limit)
      .toArray();
  }

  async getBlindBuddyConfig(guildId: string): Promise<BlindBuddyConfig | null> {
    const doc = await this.blindBuddyConfigs.findOne({ guildId }, { projection: { _id: 0 } });
    return doc ?? null;
  }

  async upsertBlindBuddyConfig(config: BlindBuddyConfig): Promise<void> {
    await this.blindBuddyConfigs.updateOne(
      { guildId: config.guildId },
      { $set: { ...config } },
      { upsert: true },
    );
  }

  async getBlindBuddyWeek(guildId: string, weekKey: string): Promise<BlindBuddyWeekState | null> {
    const doc = await this.blindBuddyWeeks.findOne(
      { guildId, weekKey },
      { projection: { _id: 0 } },
    );
    return doc ?? null;
  }

  async upsertBlindBuddyWeek(state: BlindBuddyWeekState): Promise<void> {
    await this.blindBuddyWeeks.updateOne(
      { guildId: state.guildId, weekKey: state.weekKey },
      { $set: { ...state } },
      { upsert: true },
    );
  }

  async getVibeCheckConfig(guildId: string): Promise<VibeCheckConfig | null> {
    const doc = await this.vibeCheckConfigs.findOne({ guildId }, { projection: { _id: 0 } });
    return doc ?? null;
  }

  async upsertVibeCheckConfig(config: VibeCheckConfig): Promise<void> {
    await this.vibeCheckConfigs.updateOne(
      { guildId: config.guildId },
      { $set: { ...config } },
      { upsert: true },
    );
  }

  async getVibeCheckDay(guildId: string, dayKey: string): Promise<VibeCheckDayState | null> {
    const doc = await this.vibeCheckDays.findOne({ guildId, dayKey }, { projection: { _id: 0 } });
    return doc ?? null;
  }

  async upsertVibeCheckDay(state: VibeCheckDayState): Promise<void> {
    await this.vibeCheckDays.updateOne(
      { guildId: state.guildId, dayKey: state.dayKey },
      { $set: { ...state } },
      { upsert: true },
    );
  }

  async getWordleConfig(guildId: string): Promise<WordleConfig | null> {
    const doc = await this.wordleConfigs.findOne({ guildId }, { projection: { _id: 0 } });
    return doc ?? null;
  }

  async upsertWordleConfig(config: WordleConfig): Promise<void> {
    await this.wordleConfigs.updateOne(
      { guildId: config.guildId },
      { $set: { ...config } },
      { upsert: true },
    );
  }

  async getWordlePlay(guildId: string, dayKey: string, userId: string): Promise<WordlePlay | null> {
    const doc = await this.wordlePlays.findOne(
      { guildId, dayKey, userId },
      { projection: { _id: 0 } },
    );
    return doc ?? null;
  }

  async upsertWordlePlay(play: WordlePlay): Promise<void> {
    await this.wordlePlays.updateOne(
      { guildId: play.guildId, dayKey: play.dayKey, userId: play.userId },
      { $set: { ...play } },
      { upsert: true },
    );
  }

  async getWordleDayPlays(guildId: string, dayKey: string): Promise<WordlePlay[]> {
    const docs = await this.wordlePlays
      .find({ guildId, dayKey }, { projection: { _id: 0 } })
      .toArray();
    return docs.sort((a, b) => {
      const aWon = a.status === 'won' ? 0 : 1;
      const bWon = b.status === 'won' ? 0 : 1;
      if (aWon !== bWon) return aWon - bWon;
      if (a.attempts !== b.attempts) return a.attempts - b.attempts;
      return (a.finishedAt ?? a.updatedAt) - (b.finishedAt ?? b.updatedAt);
    });
  }

  async getWordleUserPlays(guildId: string, userId: string, limit = 90): Promise<WordlePlay[]> {
    return this.wordlePlays
      .find({ guildId, userId }, { projection: { _id: 0 } })
      .sort({ dayKey: -1 })
      .limit(limit)
      .toArray();
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}
