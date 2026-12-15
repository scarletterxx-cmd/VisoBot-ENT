import type { RepTagKey } from '../config/economy.js';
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

export interface BotRepository {
  // Guild settings
  getGuildSettings(guildId: string): Promise<GuildSettings | null>;
  getAllGuildSettings(): Promise<GuildSettings[]>;
  upsertGuildSettings(settings: GuildSettings, updatedAt: number): Promise<void>;

  // Users & engagement
  getUser(guildId: string, userId: string): Promise<UserProfile | null>;
  updateRepCard(
    guildId: string,
    userId: string,
    patch: {
      repCardMessage?: string | null;
      repCardImageUrl?: string | null;
      repCardImageData?: string | null;
      repCardColorHex?: string | null;
    },
    timestamp: number,
  ): Promise<UserProfile>;
  updateUserPreferences(
    guildId: string,
    userId: string,
    patch: {
      dailyReminderOptIn?: boolean;
      lastDailyReminderDay?: string | null;
      roomPreset?: RoomPreset | null;
    },
    timestamp: number,
  ): Promise<UserProfile>;
  getDailyReminderCandidates(today: string, minStreak: number): Promise<UserProfile[]>;
  recordVoiceMinutes(params: {
    guildId: string;
    userId: string;
    minutes: number;
    intervalMinutes: number;
    rewardPoints: number;
    timestamp: number;
  }): Promise<RecordVoiceActivityResult>;
  getRecentRepLogs(guildId: string, userId: string, limit: number): Promise<RepLogEntry[]>;
  getRepTagCounts(guildId: string, userId: string): Promise<Partial<Record<RepTagKey, number>>>;
  getRecentPointTransactions(
    guildId: string,
    userId: string,
    limit: number,
  ): Promise<PointTransactionEntry[]>;
  getLeaderboard(
    guildId: string,
    category: LeaderboardCategory,
    limit: number,
  ): Promise<LeaderboardEntry[]>;
  giveRepAtomic(params: {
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
  }): Promise<GiveRepResult>;
  claimDailyAtomic(params: {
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
  }): Promise<ClaimDailyOutcome>;
  addVisoPoints(
    guildId: string,
    userId: string,
    amount: number,
    reason: string,
    timestamp: number,
  ): Promise<number>;
  spendVisoPoints(
    guildId: string,
    userId: string,
    amount: number,
    reason: string,
    timestamp: number,
  ): Promise<SpendPointsResult>;
  adjustTestStats(
    guildId: string,
    userId: string,
    delta: { repDelta?: number; pointsDelta?: number },
    timestamp: number,
  ): Promise<UserProfile>;
  resetDailyForTest(guildId: string, userId: string, timestamp: number): Promise<void>;

  // Private rooms
  getRoomByChannel(channelId: string): Promise<PrivateRoom | null>;
  getRoomByOwner(guildId: string, ownerId: string): Promise<PrivateRoom | null>;
  getRoomsByModerator(guildId: string, userId: string): Promise<PrivateRoom[]>;
  getAllRooms(): Promise<PrivateRoom[]>;
  insertRoom(room: PrivateRoom): Promise<void>;
  updateRoom(room: PrivateRoom): Promise<void>;
  deleteRoomRecord(channelId: string): Promise<void>;

  // Shop items & purchases
  seedShopItems(items: ShopItem[]): Promise<void>;
  upsertShopItem(item: ShopItem): Promise<void>;
  getShopItems(guildId: string, includeDisabled: boolean): Promise<ShopItem[]>;
  getShopItem(guildId: string, itemKey: string): Promise<ShopItem | null>;
  getActivePurchases(guildId: string, userId: string): Promise<UserPurchase[]>;
  getActivePurchaseByItem(
    guildId: string,
    userId: string,
    itemKey: string,
  ): Promise<UserPurchase | null>;
  getPurchaseById(id: string): Promise<UserPurchase | null>;
  getAllExpirableActivePurchases(): Promise<UserPurchase[]>;
  createPurchase(purchase: Omit<UserPurchase, 'id'>): Promise<UserPurchase>;
  extendPurchase(id: string, expiresAt: number): Promise<void>;
  updatePurchaseMeta(
    id: string,
    patch: { autoRenew?: boolean; expiryWarnedAt?: number | null },
  ): Promise<void>;
  deactivatePurchase(id: string): Promise<void>;

  // Starboard
  getStarboardEntry(guildId: string, sourceMessageId: string): Promise<StarboardEntry | null>;
  upsertStarboardEntry(entry: StarboardEntry): Promise<void>;
  deleteStarboardEntry(guildId: string, sourceMessageId: string): Promise<void>;

  // Weekly champions stats
  incrementWeeklyStat(params: {
    guildId: string;
    weekKey: string;
    userId: string;
    field: WeeklyCategory;
    delta: number;
    timestamp: number;
  }): Promise<void>;
  getWeeklyTop(
    guildId: string,
    weekKey: string,
    field: WeeklyCategory,
    limit: number,
  ): Promise<WeeklyUserStats[]>;
  getWeeklyUserStats(
    guildId: string,
    weekKey: string,
    userId: string,
  ): Promise<WeeklyUserStats | null>;

  // Weekly VisoGazete
  getGazetteConfig(guildId: string): Promise<GazetteConfig | null>;
  upsertGazetteConfig(config: GazetteConfig): Promise<void>;
  incrementGazetteMetrics(params: {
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
  }): Promise<void>;
  incrementGazettePair(params: {
    guildId: string;
    weekKey: string;
    userA: string;
    userB: string;
    replyDelta?: number;
    repDelta?: number;
    scoreDelta: number;
    timestamp: number;
  }): Promise<void>;
  getGazetteWeekMetrics(guildId: string, weekKey: string): Promise<GazetteUserMetrics[]>;
  getGazetteWeekPairs(
    guildId: string,
    weekKey: string,
    limit: number,
  ): Promise<GazettePairMetrics[]>;
  saveGazetteArchive(edition: GazetteArchivedEdition): Promise<void>;
  getGazetteArchiveList(guildId: string, limit?: number): Promise<GazetteArchivedEdition[]>;

  // Blind Buddy (Haftalık Rastgele Eşleşme)
  getBlindBuddyConfig(guildId: string): Promise<BlindBuddyConfig | null>;
  upsertBlindBuddyConfig(config: BlindBuddyConfig): Promise<void>;
  getBlindBuddyWeek(guildId: string, weekKey: string): Promise<BlindBuddyWeekState | null>;
  upsertBlindBuddyWeek(state: BlindBuddyWeekState): Promise<void>;

  // Vibe Check (Akşam Ruh Hali Barometresi)
  getVibeCheckConfig(guildId: string): Promise<VibeCheckConfig | null>;
  upsertVibeCheckConfig(config: VibeCheckConfig): Promise<void>;
  getVibeCheckDay(guildId: string, dayKey: string): Promise<VibeCheckDayState | null>;
  upsertVibeCheckDay(state: VibeCheckDayState): Promise<void>;

  // Daily Turkish Wordle
  getWordleConfig(guildId: string): Promise<WordleConfig | null>;
  upsertWordleConfig(config: WordleConfig): Promise<void>;
  getWordlePlay(guildId: string, dayKey: string, userId: string): Promise<WordlePlay | null>;
  upsertWordlePlay(play: WordlePlay): Promise<void>;
  getWordleDayPlays(guildId: string, dayKey: string): Promise<WordlePlay[]>;
  getWordleUserPlays(guildId: string, userId: string, limit?: number): Promise<WordlePlay[]>;

  close(): Promise<void>;
}
