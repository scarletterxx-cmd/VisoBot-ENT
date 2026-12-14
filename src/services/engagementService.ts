import { ECONOMY_CONFIG, type RepTagKey } from '../config/economy.js';
import type { BotRepository } from '../db/repository.js';
import type {
  ClaimDailyResult,
  GiveRepResult,
  GuildSettings,
  LeaderboardCategory,
  LeaderboardEntry,
  PointTransactionEntry,
  RecordVoiceActivityResult,
  RepLogEntry,
  RepSource,
  RoomPreset,
  SpendPointsResult,
  UserProfile,
} from '../db/types.js';
import { getCalendarDay, getPreviousCalendarDay, msUntilNextDay } from '../utils/time.js';

export type {
  ClaimDailyResult,
  GiveRepResult,
  GuildSettings,
  LeaderboardCategory,
  LeaderboardEntry,
  PointTransactionEntry,
  RecordVoiceActivityResult,
  RepLogEntry,
  RepSource,
  SpendPointsResult,
  UserProfile,
};

export class EngagementService {
  private readonly repo: BotRepository;
  private readonly timeZone: string;
  private readonly now: () => number;

  constructor(repo: BotRepository, options?: { timeZone?: string; now?: () => number }) {
    this.repo = repo;
    this.timeZone = options?.timeZone ?? 'Europe/Istanbul';
    this.now = options?.now ?? (() => Date.now());
  }

  private defaultSettings(guildId: string): GuildSettings {
    return {
      guildId,
      repGiverCooldownMs: ECONOMY_CONFIG.rep.giverCooldownMs,
      repTargetCooldownMs: ECONOMY_CONFIG.rep.sameTargetCooldownMs,
      repRewardPoints: ECONOMY_CONFIG.rep.recipientVisoPoints,
      replyRepEnabled: true,
      repReactionEmoji: ECONOMY_CONFIG.rep.defaultReactionEmoji,
      repLogChannelId: null,
      happyHourEnabled: true,
      voiceActivityEnabled: true,
      voiceIntervalMinutes: ECONOMY_CONFIG.voice.intervalMinutes,
      voiceRewardPoints: ECONOMY_CONFIG.voice.rewardPoints,
      voiceMinMembers: ECONOMY_CONFIG.voice.minMembers,
      voiceHappyHourEnabled: ECONOMY_CONFIG.voice.happyHourEnabled,
      voiceHappyHourTriggerUsers: ECONOMY_CONFIG.voice.happyHourTriggerUsers,
      voiceHappyHourChancePercent: ECONOMY_CONFIG.voice.happyHourChancePercent,
      voiceHappyHourRewardPoints: ECONOMY_CONFIG.voice.happyHourRewardPoints,
      voiceHappyHourMentionUsers: true,
      voiceAnnounceChannelId: null,
      roomCategoryId: null,
      roomMinRep: ECONOMY_CONFIG.privateRooms.minRepRequired,
      roomPrice1d: ECONOMY_CONFIG.privateRooms.prices[1],
      roomPrice7d: ECONOMY_CONFIG.privateRooms.prices[7],
      roomPrice30d: ECONOMY_CONFIG.privateRooms.prices[30],
      roomInfoChannelId: null,
      roomInfoMessageId: null,
      eventChannelId: null,
      eventRoleId: null,
      guessEnabled: true,
      autoEventMode: 'all',
      guessMin: ECONOMY_CONFIG.numberGuess.min,
      guessMax: ECONOMY_CONFIG.numberGuess.max,
      guessRewardPoints: ECONOMY_CONFIG.numberGuess.rewardPoints,
      guessIntervalMs: ECONOMY_CONFIG.numberGuess.autoIntervalMs,
      mainChatChannelId: null,
      shopChannelId: null,
      shopMessageId: null,
      welcomeEnabled: true,
      welcomeChannelId: null,
      welcomeMessage: null,
      welcomeAutoRoleId: null,
      boostEnabled: true,
      boostChannelId: null,
      boostRewardPoints: ECONOMY_CONFIG.welcome.defaultBoostRewardPoints,
      boostMessage: null,
      starboardEnabled: true,
      starboardChannelId: null,
      starboardThreshold: ECONOMY_CONFIG.starboard.defaultThreshold,
      starboardEmoji: ECONOMY_CONFIG.starboard.defaultEmoji,
      starboardRewardPoints: ECONOMY_CONFIG.starboard.defaultRewardPoints,
      weeklyEnabled: true,
      weeklyChannelId: null,
      weeklyRoleId: null,
      weeklyRewardPoints: ECONOMY_CONFIG.weeklyChampions.defaultRewardPoints,
      lastWeeklySummaryWeek: null,
      auditLogChannelId: null,
      shopDiscountPercent: 0,
      shopDiscountCategory: null,
      shopDiscountEndsAt: null,
      eventQuietHoursEnabled: true,
      eventQuietStartHour: 0,
      eventQuietEndHour: 8,
      eventRequireActivity: true,
    };
  }

  getAllGuildSettings(): Promise<GuildSettings[]> {
    return this.repo.getAllGuildSettings();
  }

  async getGuildSettings(guildId: string): Promise<GuildSettings> {
    const stored = await this.repo.getGuildSettings(guildId);
    return stored ? { ...this.defaultSettings(guildId), ...stored } : this.defaultSettings(guildId);
  }

  async updateGuildSettings(
    guildId: string,
    patch: Partial<Omit<GuildSettings, 'guildId'>>,
  ): Promise<GuildSettings> {
    const current = await this.getGuildSettings(guildId);
    const next: GuildSettings = {
      guildId,
      repGiverCooldownMs: patch.repGiverCooldownMs ?? current.repGiverCooldownMs,
      repTargetCooldownMs: patch.repTargetCooldownMs ?? current.repTargetCooldownMs,
      repRewardPoints: patch.repRewardPoints ?? current.repRewardPoints,
      replyRepEnabled: patch.replyRepEnabled ?? current.replyRepEnabled,
      repReactionEmoji: patch.repReactionEmoji ?? current.repReactionEmoji,
      repLogChannelId:
        patch.repLogChannelId === undefined ? current.repLogChannelId : patch.repLogChannelId,
      happyHourEnabled: patch.happyHourEnabled ?? current.happyHourEnabled,
      voiceActivityEnabled: patch.voiceActivityEnabled ?? current.voiceActivityEnabled,
      voiceIntervalMinutes: patch.voiceIntervalMinutes ?? current.voiceIntervalMinutes,
      voiceRewardPoints: patch.voiceRewardPoints ?? current.voiceRewardPoints,
      voiceMinMembers: patch.voiceMinMembers ?? current.voiceMinMembers,
      voiceHappyHourEnabled: patch.voiceHappyHourEnabled ?? current.voiceHappyHourEnabled,
      voiceHappyHourTriggerUsers:
        patch.voiceHappyHourTriggerUsers ?? current.voiceHappyHourTriggerUsers,
      voiceHappyHourChancePercent:
        patch.voiceHappyHourChancePercent ?? current.voiceHappyHourChancePercent,
      voiceHappyHourRewardPoints:
        patch.voiceHappyHourRewardPoints ?? current.voiceHappyHourRewardPoints,
      voiceHappyHourMentionUsers:
        patch.voiceHappyHourMentionUsers ?? current.voiceHappyHourMentionUsers,
      voiceAnnounceChannelId:
        patch.voiceAnnounceChannelId === undefined
          ? current.voiceAnnounceChannelId
          : patch.voiceAnnounceChannelId,
      roomCategoryId:
        patch.roomCategoryId === undefined ? current.roomCategoryId : patch.roomCategoryId,
      roomMinRep: patch.roomMinRep ?? current.roomMinRep,
      roomPrice1d: patch.roomPrice1d ?? current.roomPrice1d,
      roomPrice7d: patch.roomPrice7d ?? current.roomPrice7d,
      roomPrice30d: patch.roomPrice30d ?? current.roomPrice30d,
      roomInfoChannelId:
        patch.roomInfoChannelId === undefined ? current.roomInfoChannelId : patch.roomInfoChannelId,
      roomInfoMessageId:
        patch.roomInfoMessageId === undefined ? current.roomInfoMessageId : patch.roomInfoMessageId,
      eventChannelId:
        patch.eventChannelId === undefined ? current.eventChannelId : patch.eventChannelId,
      eventRoleId: patch.eventRoleId === undefined ? current.eventRoleId : patch.eventRoleId,
      guessEnabled: patch.guessEnabled ?? current.guessEnabled,
      autoEventMode: patch.autoEventMode ?? current.autoEventMode,
      guessMin: patch.guessMin ?? current.guessMin,
      guessMax: patch.guessMax ?? current.guessMax,
      guessRewardPoints: patch.guessRewardPoints ?? current.guessRewardPoints,
      guessIntervalMs: patch.guessIntervalMs ?? current.guessIntervalMs,
      mainChatChannelId:
        patch.mainChatChannelId === undefined ? current.mainChatChannelId : patch.mainChatChannelId,
      shopChannelId:
        patch.shopChannelId === undefined ? current.shopChannelId : patch.shopChannelId,
      shopMessageId:
        patch.shopMessageId === undefined ? current.shopMessageId : patch.shopMessageId,
      welcomeEnabled: patch.welcomeEnabled ?? current.welcomeEnabled,
      welcomeChannelId:
        patch.welcomeChannelId === undefined ? current.welcomeChannelId : patch.welcomeChannelId,
      welcomeMessage:
        patch.welcomeMessage === undefined ? current.welcomeMessage : patch.welcomeMessage,
      welcomeAutoRoleId:
        patch.welcomeAutoRoleId === undefined ? current.welcomeAutoRoleId : patch.welcomeAutoRoleId,
      boostEnabled: patch.boostEnabled ?? current.boostEnabled,
      boostChannelId:
        patch.boostChannelId === undefined ? current.boostChannelId : patch.boostChannelId,
      boostRewardPoints: patch.boostRewardPoints ?? current.boostRewardPoints,
      boostMessage: patch.boostMessage === undefined ? current.boostMessage : patch.boostMessage,
      starboardEnabled: patch.starboardEnabled ?? current.starboardEnabled,
      starboardChannelId:
        patch.starboardChannelId === undefined
          ? current.starboardChannelId
          : patch.starboardChannelId,
      starboardThreshold: patch.starboardThreshold ?? current.starboardThreshold,
      starboardEmoji: patch.starboardEmoji ?? current.starboardEmoji,
      starboardRewardPoints: patch.starboardRewardPoints ?? current.starboardRewardPoints,
      weeklyEnabled: patch.weeklyEnabled ?? current.weeklyEnabled,
      weeklyChannelId:
        patch.weeklyChannelId === undefined ? current.weeklyChannelId : patch.weeklyChannelId,
      weeklyRoleId: patch.weeklyRoleId === undefined ? current.weeklyRoleId : patch.weeklyRoleId,
      weeklyRewardPoints: patch.weeklyRewardPoints ?? current.weeklyRewardPoints,
      lastWeeklySummaryWeek:
        patch.lastWeeklySummaryWeek === undefined
          ? current.lastWeeklySummaryWeek
          : patch.lastWeeklySummaryWeek,
      auditLogChannelId:
        patch.auditLogChannelId === undefined ? current.auditLogChannelId : patch.auditLogChannelId,
      shopDiscountPercent: patch.shopDiscountPercent ?? current.shopDiscountPercent,
      shopDiscountCategory:
        patch.shopDiscountCategory === undefined
          ? current.shopDiscountCategory
          : patch.shopDiscountCategory,
      shopDiscountEndsAt:
        patch.shopDiscountEndsAt === undefined
          ? current.shopDiscountEndsAt
          : patch.shopDiscountEndsAt,
      eventQuietHoursEnabled: patch.eventQuietHoursEnabled ?? current.eventQuietHoursEnabled,
      eventQuietStartHour: patch.eventQuietStartHour ?? current.eventQuietStartHour,
      eventQuietEndHour: patch.eventQuietEndHour ?? current.eventQuietEndHour,
      eventRequireActivity: patch.eventRequireActivity ?? current.eventRequireActivity,
    };

    await this.repo.upsertGuildSettings(next, this.now());
    return next;
  }

  async getProfile(guildId: string, userId: string): Promise<UserProfile> {
    const user = await this.repo.getUser(guildId, userId);
    if (!user) {
      return {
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
      };
    }
    return user;
  }

  updateRepCard(
    guildId: string,
    userId: string,
    patch: {
      repCardMessage?: string | null;
      repCardImageUrl?: string | null;
      repCardImageData?: string | null;
      repCardColorHex?: string | null;
    },
  ): Promise<UserProfile> {
    const sanitizedPatch = {
      ...(patch.repCardMessage !== undefined
        ? {
            repCardMessage: patch.repCardMessage?.trim()
              ? patch.repCardMessage.trim().slice(0, ECONOMY_CONFIG.rep.maxCardMessageLength)
              : null,
          }
        : {}),
      ...(patch.repCardImageUrl !== undefined ? { repCardImageUrl: patch.repCardImageUrl } : {}),
      ...(patch.repCardImageData !== undefined ? { repCardImageData: patch.repCardImageData } : {}),
      ...(patch.repCardColorHex !== undefined ? { repCardColorHex: patch.repCardColorHex } : {}),
    };

    return this.repo.updateRepCard(guildId, userId, sanitizedPatch, this.now());
  }

  updateUserPreferences(
    guildId: string,
    userId: string,
    patch: {
      dailyReminderOptIn?: boolean;
      lastDailyReminderDay?: string | null;
      roomPreset?: RoomPreset | null;
    },
  ): Promise<UserProfile> {
    return this.repo.updateUserPreferences(guildId, userId, patch, this.now());
  }

  getDailyReminderCandidates(minStreak = 3): Promise<UserProfile[]> {
    const today = getCalendarDay(this.now(), this.timeZone);
    return this.repo.getDailyReminderCandidates(today, minStreak);
  }

  getTodayKey(): string {
    return getCalendarDay(this.now(), this.timeZone);
  }

  recordVoiceMinutes(params: {
    guildId: string;
    userId: string;
    minutes: number;
    intervalMinutes: number;
    rewardPoints: number;
  }): Promise<RecordVoiceActivityResult> {
    return this.repo.recordVoiceMinutes({
      ...params,
      timestamp: this.now(),
    });
  }

  getRecentRepLogs(guildId: string, userId: string, limit = 5): Promise<RepLogEntry[]> {
    return this.repo.getRecentRepLogs(guildId, userId, limit);
  }

  getRepTagCounts(guildId: string, userId: string): Promise<Partial<Record<RepTagKey, number>>> {
    return this.repo.getRepTagCounts(guildId, userId);
  }

  getRecentPointTransactions(
    guildId: string,
    userId: string,
    limit = 6,
  ): Promise<PointTransactionEntry[]> {
    return this.repo.getRecentPointTransactions(guildId, userId, limit);
  }

  spendVisoPoints(
    guildId: string,
    userId: string,
    amount: number,
    reason: string,
  ): Promise<SpendPointsResult> {
    return this.repo.spendVisoPoints(guildId, userId, amount, reason, this.now());
  }

  refundVisoPoints(
    guildId: string,
    userId: string,
    amount: number,
    reason: string,
  ): Promise<number> {
    return this.repo.addVisoPoints(guildId, userId, amount, reason, this.now());
  }

  adjustTestStats(
    guildId: string,
    userId: string,
    delta: { repDelta?: number; pointsDelta?: number },
  ): Promise<UserProfile> {
    return this.repo.adjustTestStats(guildId, userId, delta, this.now());
  }

  resetDailyForTest(guildId: string, userId: string): Promise<void> {
    return this.repo.resetDailyForTest(guildId, userId, this.now());
  }

  async giveRep(params: {
    guildId: string;
    fromUserId: string;
    toUserId: string;
    reason?: string;
    tag?: RepTagKey;
    source: RepSource;
  }): Promise<GiveRepResult> {
    const { guildId, fromUserId, toUserId, source } = params;
    if (fromUserId === toUserId) {
      return { ok: false, code: 'SELF_REP' };
    }

    const sanitizedReason = params.reason?.trim()
      ? params.reason.trim().slice(0, ECONOMY_CONFIG.rep.maxReasonLength)
      : null;
    const tag = params.tag ?? null;
    const settings = await this.getGuildSettings(guildId);

    return this.repo.giveRepAtomic({
      guildId,
      fromUserId,
      toUserId,
      reason: sanitizedReason,
      tag,
      source,
      giverCooldownMs: settings.repGiverCooldownMs,
      targetCooldownMs: settings.repTargetCooldownMs,
      rewardPoints: settings.repRewardPoints,
      timestamp: this.now(),
    });
  }

  awardBonusPoints(
    guildId: string,
    userId: string,
    points: number,
    reason: string,
  ): Promise<number> {
    return this.repo.addVisoPoints(guildId, userId, points, reason, this.now());
  }

  awardHappyHourBonus(guildId: string, userId: string, points: number): Promise<number> {
    return this.awardBonusPoints(guildId, userId, points, 'happy_hour');
  }

  awardVoiceHappyHourBonus(guildId: string, userId: string, points: number): Promise<number> {
    return this.awardBonusPoints(guildId, userId, points, 'voice_happy_hour');
  }

  async claimDaily(guildId: string, userId: string): Promise<ClaimDailyResult> {
    const timestamp = this.now();
    const today = getCalendarDay(timestamp, this.timeZone);
    const yesterday = getPreviousCalendarDay(today);

    const outcome = await this.repo.claimDailyAtomic({
      guildId,
      userId,
      today,
      yesterday,
      basePoints: ECONOMY_CONFIG.daily.basePoints,
      streakBonusPerDay: ECONOMY_CONFIG.daily.streakBonusPerDay,
      maxStreakBonus: ECONOMY_CONFIG.daily.maxStreakBonus,
      milestoneIntervalDays: ECONOMY_CONFIG.daily.milestoneIntervalDays,
      milestoneBonusPoints: ECONOMY_CONFIG.daily.milestoneBonusPoints,
      timestamp,
    });

    if (!outcome.ok) {
      return {
        ok: false,
        code: 'ALREADY_CLAIMED',
        remainingMs: msUntilNextDay(timestamp, this.timeZone),
        streakCount: outcome.streakCount,
      };
    }

    return outcome;
  }

  getLeaderboard(
    guildId: string,
    category: LeaderboardCategory,
    limit = 10,
  ): Promise<LeaderboardEntry[]> {
    return this.repo.getLeaderboard(guildId, category, limit);
  }

  async getLeaderboardRank(
    guildId: string,
    userId: string,
    category: LeaderboardCategory,
  ): Promise<{ rank: number; entry: LeaderboardEntry } | null> {
    const entries = await this.repo.getLeaderboard(guildId, category, 500);
    const index = entries.findIndex((entry) => entry.userId === userId);
    if (index === -1) return null;
    const entry = entries[index];
    if (!entry) return null;
    return { rank: index + 1, entry };
  }
}
