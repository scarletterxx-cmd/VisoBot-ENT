import type { DatabaseSync } from 'node:sqlite';
import type { RepTagKey } from '../config/economy.js';
import type { BotRepository } from './repository.js';
import type {
  AutoEventMode,
  BlindBuddyConfig,
  BlindBuddyPair,
  BlindBuddyWeekState,
  ChatPermKey,
  ClaimDailyOutcome,
  GazetteArchivedAward,
  GazetteArchivedEdition,
  GazetteArchivedSummary,
  GazetteCategoryKey,
  GazetteCategoryOverride,
  GazetteConfig,
  GazetteCustomStory,
  GazettePairMetrics,
  GazetteTone,
  GazetteUserMetrics,
  GiveRepResult,
  GuildSettings,
  LeaderboardCategory,
  LeaderboardEntry,
  PointTransactionEntry,
  PrivateRoom,
  RepLogEntry,
  RepSource,
  RoomPreset,
  ShopCategory,
  ShopItem,
  SpendPointsResult,
  StarboardEntry,
  UserProfile,
  UserPurchase,
  VibeCheckConfig,
  VibeCheckDayState,
  VibeMoodKey,
  WeeklyCategory,
  WeeklyUserStats,
  WordleConfig,
  WordlePlay,
  WordlePlayStatus,
} from './types.js';

interface UserRow {
  guild_id: string;
  user_id: string;
  rep_count: number;
  viso_points: number;
  streak_count: number;
  best_streak: number;
  last_daily_day: string | null;
  last_rep_given_at: number | null;
  voice_minutes: number;
  voice_progress_minutes: number;
  rep_card_message: string | null;
  rep_card_image_url: string | null;
  rep_card_image_data: string | null;
  rep_card_color_hex: string | null;
  daily_reminder_opt_in: number;
  last_daily_reminder_day: string | null;
  room_preset: string | null;
}

interface GuildSettingsRow {
  guild_id: string;
  rep_giver_cooldown_ms: number;
  rep_target_cooldown_ms: number;
  rep_reward_points: number;
  reply_rep_enabled: number;
  rep_reaction_emoji: string;
  rep_log_channel_id: string | null;
  happy_hour_enabled: number;
  voice_activity_enabled: number;
  voice_interval_minutes: number;
  voice_reward_points: number;
  voice_min_members: number;
  voice_happy_hour_enabled: number;
  voice_happy_hour_trigger_users: number;
  voice_happy_hour_chance_percent: number;
  voice_happy_hour_reward_points: number;
  voice_happy_hour_mention_users: number;
  voice_announce_channel_id: string | null;
  room_category_id: string | null;
  room_min_rep: number;
  room_price_1d: number;
  room_price_7d: number;
  room_price_30d: number;
  room_info_channel_id: string | null;
  room_info_message_id: string | null;
  event_channel_id: string | null;
  event_role_id: string | null;
  guess_enabled: number;
  auto_event_mode: AutoEventMode;
  guess_min: number;
  guess_max: number;
  guess_reward_points: number;
  guess_interval_ms: number;
  main_chat_channel_id: string | null;
  shop_channel_id: string | null;
  shop_message_id: string | null;
  welcome_enabled: number;
  welcome_channel_id: string | null;
  welcome_message: string | null;
  welcome_auto_role_id: string | null;
  boost_enabled: number;
  boost_channel_id: string | null;
  boost_reward_points: number;
  boost_message: string | null;
  starboard_enabled: number;
  starboard_channel_id: string | null;
  starboard_threshold: number;
  starboard_emoji: string;
  starboard_reward_points: number;
  weekly_enabled: number;
  weekly_channel_id: string | null;
  weekly_role_id: string | null;
  weekly_reward_points: number;
  last_weekly_summary_week: string | null;
  audit_log_channel_id: string | null;
  shop_discount_percent: number;
  shop_discount_category: string | null;
  shop_discount_ends_at: number | null;
  event_quiet_hours_enabled: number;
  event_quiet_start_hour: number;
  event_quiet_end_hour: number;
  event_require_activity: number;
}

interface PrivateRoomRow {
  channel_id: string;
  guild_id: string;
  owner_id: string;
  channel_name: string;
  user_limit: number;
  is_locked: number;
  is_hidden: number;
  banned_user_ids: string;
  allowed_user_ids: string;
  moderator_user_ids: string;
  control_message_id: string | null;
  expires_at: number;
  expiry_warned: number;
  created_at: number;
  updated_at: number;
}

interface ShopItemRow {
  guild_id: string;
  item_key: string;
  category: ShopCategory;
  name: string;
  description: string;
  emoji: string;
  price: number;
  duration_days: number | null;
  role_id: string | null;
  perm_key: ChatPermKey | null;
  enabled: number;
  sort_order: number;
}

interface UserPurchaseRow {
  id: number;
  guild_id: string;
  user_id: string;
  item_key: string;
  category: ShopCategory;
  role_id: string | null;
  channel_id: string | null;
  perm_key: ChatPermKey | null;
  expires_at: number | null;
  active: number;
  auto_renew: number;
  expiry_warned_at: number | null;
  created_at: number;
}

function parseRoomPreset(raw: string | null): RoomPreset | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (typeof obj.channelName !== 'string' || typeof obj.userLimit !== 'number') return null;
    const mods = Array.isArray(obj.moderatorUserIds)
      ? obj.moderatorUserIds.filter((x): x is string => typeof x === 'string')
      : [];
    return {
      channelName: obj.channelName,
      userLimit: obj.userLimit,
      moderatorUserIds: mods,
    };
  } catch {
    return null;
  }
}

function parseIdList(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export class SqliteRepository implements BotRepository {
  private readonly db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  private runInTransaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  private ensureUserSync(guildId: string, userId: string, timestamp: number): UserRow {
    this.db
      .prepare(
        `INSERT INTO users (guild_id, user_id, created_at, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT (guild_id, user_id) DO NOTHING`,
      )
      .run(guildId, userId, timestamp, timestamp);

    return this.db
      .prepare(
        `SELECT guild_id, user_id, rep_count, viso_points, streak_count, best_streak, last_daily_day, last_rep_given_at,
                voice_minutes, voice_progress_minutes, rep_card_message, rep_card_image_url, rep_card_image_data,
                rep_card_color_hex, daily_reminder_opt_in, last_daily_reminder_day, room_preset
         FROM users
         WHERE guild_id = ? AND user_id = ?`,
      )
      .get(guildId, userId) as unknown as UserRow;
  }

  private mapUser(row: UserRow): UserProfile {
    return {
      guildId: row.guild_id,
      userId: row.user_id,
      repCount: row.rep_count,
      visoPoints: row.viso_points,
      streakCount: row.streak_count,
      bestStreak: row.best_streak,
      lastDailyDay: row.last_daily_day,
      lastRepGivenAt: row.last_rep_given_at,
      voiceMinutes: row.voice_minutes,
      voiceProgressMinutes: row.voice_progress_minutes,
      repCardMessage: row.rep_card_message,
      repCardImageUrl: row.rep_card_image_url,
      repCardImageData: row.rep_card_image_data,
      repCardColorHex: row.rep_card_color_hex ?? null,
      dailyReminderOptIn: row.daily_reminder_opt_in === 1,
      lastDailyReminderDay: row.last_daily_reminder_day ?? null,
      roomPreset: parseRoomPreset(row.room_preset ?? null),
    };
  }

  private mapSettings(row: GuildSettingsRow): GuildSettings {
    return {
      guildId: row.guild_id,
      repGiverCooldownMs: row.rep_giver_cooldown_ms,
      repTargetCooldownMs: row.rep_target_cooldown_ms,
      repRewardPoints: row.rep_reward_points,
      replyRepEnabled: row.reply_rep_enabled === 1,
      repReactionEmoji: row.rep_reaction_emoji,
      repLogChannelId: row.rep_log_channel_id,
      happyHourEnabled: row.happy_hour_enabled === 1,
      voiceActivityEnabled: row.voice_activity_enabled === 1,
      voiceIntervalMinutes: row.voice_interval_minutes,
      voiceRewardPoints: row.voice_reward_points,
      voiceMinMembers: row.voice_min_members,
      voiceHappyHourEnabled: row.voice_happy_hour_enabled === 1,
      voiceHappyHourTriggerUsers: row.voice_happy_hour_trigger_users,
      voiceHappyHourChancePercent: row.voice_happy_hour_chance_percent,
      voiceHappyHourRewardPoints: row.voice_happy_hour_reward_points,
      voiceHappyHourMentionUsers: row.voice_happy_hour_mention_users === 1,
      voiceAnnounceChannelId: row.voice_announce_channel_id,
      roomCategoryId: row.room_category_id,
      roomMinRep: row.room_min_rep,
      roomPrice1d: row.room_price_1d,
      roomPrice7d: row.room_price_7d,
      roomPrice30d: row.room_price_30d,
      roomInfoChannelId: row.room_info_channel_id,
      roomInfoMessageId: row.room_info_message_id,
      eventChannelId: row.event_channel_id,
      eventRoleId: row.event_role_id,
      guessEnabled: row.guess_enabled === 1,
      autoEventMode: row.auto_event_mode === 'guess_only' ? 'guess_only' : 'all',
      guessMin: row.guess_min,
      guessMax: row.guess_max,
      guessRewardPoints: row.guess_reward_points,
      guessIntervalMs: row.guess_interval_ms,
      mainChatChannelId: row.main_chat_channel_id,
      shopChannelId: row.shop_channel_id,
      shopMessageId: row.shop_message_id,
      welcomeEnabled: row.welcome_enabled === 1,
      welcomeChannelId: row.welcome_channel_id,
      welcomeMessage: row.welcome_message,
      welcomeAutoRoleId: row.welcome_auto_role_id,
      boostEnabled: row.boost_enabled === 1,
      boostChannelId: row.boost_channel_id,
      boostRewardPoints: row.boost_reward_points,
      boostMessage: row.boost_message,
      starboardEnabled: row.starboard_enabled === 1,
      starboardChannelId: row.starboard_channel_id,
      starboardThreshold: row.starboard_threshold,
      starboardEmoji: row.starboard_emoji,
      starboardRewardPoints: row.starboard_reward_points,
      weeklyEnabled: row.weekly_enabled === 1,
      weeklyChannelId: row.weekly_channel_id,
      weeklyRoleId: row.weekly_role_id,
      weeklyRewardPoints: row.weekly_reward_points,
      lastWeeklySummaryWeek: row.last_weekly_summary_week,
      auditLogChannelId: row.audit_log_channel_id ?? null,
      shopDiscountPercent: row.shop_discount_percent ?? 0,
      shopDiscountCategory:
        (row.shop_discount_category as GuildSettings['shopDiscountCategory']) ?? null,
      shopDiscountEndsAt: row.shop_discount_ends_at ?? null,
      eventQuietHoursEnabled: (row.event_quiet_hours_enabled ?? 1) === 1,
      eventQuietStartHour: row.event_quiet_start_hour ?? 0,
      eventQuietEndHour: row.event_quiet_end_hour ?? 8,
      eventRequireActivity: (row.event_require_activity ?? 1) === 1,
    };
  }

  private mapRoom(row: PrivateRoomRow): PrivateRoom {
    return {
      channelId: row.channel_id,
      guildId: row.guild_id,
      ownerId: row.owner_id,
      channelName: row.channel_name,
      userLimit: row.user_limit,
      isLocked: row.is_locked === 1,
      isHidden: row.is_hidden === 1,
      bannedUserIds: parseIdList(row.banned_user_ids),
      allowedUserIds: parseIdList(row.allowed_user_ids),
      moderatorUserIds: parseIdList(row.moderator_user_ids),
      controlMessageId: row.control_message_id,
      expiresAt: row.expires_at,
      expiryWarned: (row.expiry_warned ?? 0) === 1,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private mapShopItem(row: ShopItemRow): ShopItem {
    return {
      guildId: row.guild_id,
      itemKey: row.item_key,
      category: row.category,
      name: row.name,
      description: row.description,
      emoji: row.emoji,
      price: row.price,
      durationDays: row.duration_days,
      roleId: row.role_id,
      permKey: row.perm_key,
      enabled: row.enabled === 1,
      sortOrder: row.sort_order,
    };
  }

  private mapPurchase(row: UserPurchaseRow): UserPurchase {
    return {
      id: String(row.id),
      guildId: row.guild_id,
      userId: row.user_id,
      itemKey: row.item_key,
      category: row.category,
      roleId: row.role_id,
      channelId: row.channel_id,
      permKey: row.perm_key,
      expiresAt: row.expires_at,
      active: row.active === 1,
      autoRenew: (row.auto_renew ?? 0) === 1,
      expiryWarnedAt: row.expiry_warned_at ?? null,
      createdAt: row.created_at,
    };
  }

  getGuildSettings(guildId: string): Promise<GuildSettings | null> {
    const row = this.db
      .prepare('SELECT * FROM guild_settings WHERE guild_id = ?')
      .get(guildId) as unknown as GuildSettingsRow | undefined;
    return Promise.resolve(row ? this.mapSettings(row) : null);
  }

  getAllGuildSettings(): Promise<GuildSettings[]> {
    const rows = this.db
      .prepare('SELECT * FROM guild_settings')
      .all() as unknown as GuildSettingsRow[];
    return Promise.resolve(rows.map((r) => this.mapSettings(r)));
  }

  upsertGuildSettings(settings: GuildSettings, updatedAt: number): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO guild_settings (
           guild_id, rep_giver_cooldown_ms, rep_target_cooldown_ms, rep_reward_points,
           reply_rep_enabled, rep_reaction_emoji, rep_log_channel_id, happy_hour_enabled,
           voice_activity_enabled, voice_interval_minutes, voice_reward_points, voice_min_members,
           voice_happy_hour_enabled, voice_happy_hour_trigger_users, voice_happy_hour_chance_percent,
           voice_happy_hour_reward_points, voice_happy_hour_mention_users, voice_announce_channel_id,
           room_category_id, room_min_rep, room_price_1d, room_price_7d, room_price_30d,
           room_info_channel_id, room_info_message_id,
           event_channel_id, event_role_id, guess_enabled, auto_event_mode, guess_min, guess_max,
           guess_reward_points, guess_interval_ms,
           main_chat_channel_id, shop_channel_id, shop_message_id,
           welcome_enabled, welcome_channel_id, welcome_message, welcome_auto_role_id,
           boost_enabled, boost_channel_id, boost_reward_points, boost_message,
           starboard_enabled, starboard_channel_id, starboard_threshold, starboard_emoji, starboard_reward_points,
           weekly_enabled, weekly_channel_id, weekly_role_id, weekly_reward_points, last_weekly_summary_week,
           audit_log_channel_id, shop_discount_percent, shop_discount_category, shop_discount_ends_at,
           event_quiet_hours_enabled, event_quiet_start_hour, event_quiet_end_hour, event_require_activity,
           updated_at
         )
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (guild_id) DO UPDATE SET
           rep_giver_cooldown_ms = excluded.rep_giver_cooldown_ms,
           rep_target_cooldown_ms = excluded.rep_target_cooldown_ms,
           rep_reward_points = excluded.rep_reward_points,
           reply_rep_enabled = excluded.reply_rep_enabled,
           rep_reaction_emoji = excluded.rep_reaction_emoji,
           rep_log_channel_id = excluded.rep_log_channel_id,
           happy_hour_enabled = excluded.happy_hour_enabled,
           voice_activity_enabled = excluded.voice_activity_enabled,
           voice_interval_minutes = excluded.voice_interval_minutes,
           voice_reward_points = excluded.voice_reward_points,
           voice_min_members = excluded.voice_min_members,
           voice_happy_hour_enabled = excluded.voice_happy_hour_enabled,
           voice_happy_hour_trigger_users = excluded.voice_happy_hour_trigger_users,
           voice_happy_hour_chance_percent = excluded.voice_happy_hour_chance_percent,
           voice_happy_hour_reward_points = excluded.voice_happy_hour_reward_points,
           voice_happy_hour_mention_users = excluded.voice_happy_hour_mention_users,
           voice_announce_channel_id = excluded.voice_announce_channel_id,
           room_category_id = excluded.room_category_id,
           room_min_rep = excluded.room_min_rep,
           room_price_1d = excluded.room_price_1d,
           room_price_7d = excluded.room_price_7d,
           room_price_30d = excluded.room_price_30d,
           room_info_channel_id = excluded.room_info_channel_id,
           room_info_message_id = excluded.room_info_message_id,
           event_channel_id = excluded.event_channel_id,
           event_role_id = excluded.event_role_id,
           guess_enabled = excluded.guess_enabled,
           auto_event_mode = excluded.auto_event_mode,
           guess_min = excluded.guess_min,
           guess_max = excluded.guess_max,
           guess_reward_points = excluded.guess_reward_points,
           guess_interval_ms = excluded.guess_interval_ms,
           main_chat_channel_id = excluded.main_chat_channel_id,
           shop_channel_id = excluded.shop_channel_id,
           shop_message_id = excluded.shop_message_id,
           welcome_enabled = excluded.welcome_enabled,
           welcome_channel_id = excluded.welcome_channel_id,
           welcome_message = excluded.welcome_message,
           welcome_auto_role_id = excluded.welcome_auto_role_id,
           boost_enabled = excluded.boost_enabled,
           boost_channel_id = excluded.boost_channel_id,
           boost_reward_points = excluded.boost_reward_points,
           boost_message = excluded.boost_message,
           starboard_enabled = excluded.starboard_enabled,
           starboard_channel_id = excluded.starboard_channel_id,
           starboard_threshold = excluded.starboard_threshold,
           starboard_emoji = excluded.starboard_emoji,
           starboard_reward_points = excluded.starboard_reward_points,
           weekly_enabled = excluded.weekly_enabled,
           weekly_channel_id = excluded.weekly_channel_id,
           weekly_role_id = excluded.weekly_role_id,
           weekly_reward_points = excluded.weekly_reward_points,
           last_weekly_summary_week = excluded.last_weekly_summary_week,
           audit_log_channel_id = excluded.audit_log_channel_id,
           shop_discount_percent = excluded.shop_discount_percent,
           shop_discount_category = excluded.shop_discount_category,
           shop_discount_ends_at = excluded.shop_discount_ends_at,
           event_quiet_hours_enabled = excluded.event_quiet_hours_enabled,
           event_quiet_start_hour = excluded.event_quiet_start_hour,
           event_quiet_end_hour = excluded.event_quiet_end_hour,
           event_require_activity = excluded.event_require_activity,
           updated_at = excluded.updated_at`,
      )
      .run(
        settings.guildId,
        settings.repGiverCooldownMs,
        settings.repTargetCooldownMs,
        settings.repRewardPoints,
        settings.replyRepEnabled ? 1 : 0,
        settings.repReactionEmoji,
        settings.repLogChannelId,
        settings.happyHourEnabled ? 1 : 0,
        settings.voiceActivityEnabled ? 1 : 0,
        settings.voiceIntervalMinutes,
        settings.voiceRewardPoints,
        settings.voiceMinMembers,
        settings.voiceHappyHourEnabled ? 1 : 0,
        settings.voiceHappyHourTriggerUsers,
        settings.voiceHappyHourChancePercent,
        settings.voiceHappyHourRewardPoints,
        settings.voiceHappyHourMentionUsers ? 1 : 0,
        settings.voiceAnnounceChannelId,
        settings.roomCategoryId,
        settings.roomMinRep,
        settings.roomPrice1d,
        settings.roomPrice7d,
        settings.roomPrice30d,
        settings.roomInfoChannelId,
        settings.roomInfoMessageId,
        settings.eventChannelId,
        settings.eventRoleId,
        settings.guessEnabled ? 1 : 0,
        settings.autoEventMode,
        settings.guessMin,
        settings.guessMax,
        settings.guessRewardPoints,
        settings.guessIntervalMs,
        settings.mainChatChannelId,
        settings.shopChannelId,
        settings.shopMessageId,
        settings.welcomeEnabled ? 1 : 0,
        settings.welcomeChannelId,
        settings.welcomeMessage,
        settings.welcomeAutoRoleId,
        settings.boostEnabled ? 1 : 0,
        settings.boostChannelId,
        settings.boostRewardPoints,
        settings.boostMessage,
        settings.starboardEnabled ? 1 : 0,
        settings.starboardChannelId,
        settings.starboardThreshold,
        settings.starboardEmoji,
        settings.starboardRewardPoints,
        settings.weeklyEnabled ? 1 : 0,
        settings.weeklyChannelId,
        settings.weeklyRoleId,
        settings.weeklyRewardPoints,
        settings.lastWeeklySummaryWeek,
        settings.auditLogChannelId,
        settings.shopDiscountPercent,
        settings.shopDiscountCategory,
        settings.shopDiscountEndsAt,
        settings.eventQuietHoursEnabled ? 1 : 0,
        settings.eventQuietStartHour,
        settings.eventQuietEndHour,
        settings.eventRequireActivity ? 1 : 0,
        updatedAt,
      );
    return Promise.resolve();
  }

  getUser(guildId: string, userId: string): Promise<UserProfile | null> {
    const row = this.db
      .prepare(
        `SELECT guild_id, user_id, rep_count, viso_points, streak_count, best_streak, last_daily_day, last_rep_given_at,
                voice_minutes, voice_progress_minutes, rep_card_message, rep_card_image_url, rep_card_image_data,
                rep_card_color_hex, daily_reminder_opt_in, last_daily_reminder_day, room_preset
         FROM users WHERE guild_id = ? AND user_id = ?`,
      )
      .get(guildId, userId) as unknown as UserRow | undefined;
    return Promise.resolve(row ? this.mapUser(row) : null);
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
    timestamp: number,
  ): Promise<UserProfile> {
    const updated = this.runInTransaction(() => {
      const current = this.ensureUserSync(guildId, userId, timestamp);
      const nextMessage =
        patch.repCardMessage === undefined ? current.rep_card_message : patch.repCardMessage;
      const nextImageUrl =
        patch.repCardImageUrl === undefined ? current.rep_card_image_url : patch.repCardImageUrl;
      const nextImageData =
        patch.repCardImageData === undefined ? current.rep_card_image_data : patch.repCardImageData;
      const nextColorHex =
        patch.repCardColorHex === undefined ? current.rep_card_color_hex : patch.repCardColorHex;

      this.db
        .prepare(
          `UPDATE users
           SET rep_card_message = ?, rep_card_image_url = ?, rep_card_image_data = ?, rep_card_color_hex = ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(nextMessage, nextImageUrl, nextImageData, nextColorHex, timestamp, guildId, userId);

      return this.mapUser(this.ensureUserSync(guildId, userId, timestamp));
    });

    return Promise.resolve(updated);
  }

  updateUserPreferences(
    guildId: string,
    userId: string,
    patch: {
      dailyReminderOptIn?: boolean;
      lastDailyReminderDay?: string | null;
      roomPreset?: RoomPreset | null;
    },
    timestamp: number,
  ): Promise<UserProfile> {
    const updated = this.runInTransaction(() => {
      const current = this.ensureUserSync(guildId, userId, timestamp);
      const nextOptIn =
        patch.dailyReminderOptIn === undefined
          ? current.daily_reminder_opt_in
          : patch.dailyReminderOptIn
            ? 1
            : 0;
      const nextReminderDay =
        patch.lastDailyReminderDay === undefined
          ? current.last_daily_reminder_day
          : patch.lastDailyReminderDay;
      const nextPreset =
        patch.roomPreset === undefined
          ? current.room_preset
          : patch.roomPreset
            ? JSON.stringify(patch.roomPreset)
            : null;

      this.db
        .prepare(
          `UPDATE users
           SET daily_reminder_opt_in = ?, last_daily_reminder_day = ?, room_preset = ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(nextOptIn, nextReminderDay, nextPreset, timestamp, guildId, userId);

      return this.mapUser(this.ensureUserSync(guildId, userId, timestamp));
    });

    return Promise.resolve(updated);
  }

  getDailyReminderCandidates(today: string, minStreak: number): Promise<UserProfile[]> {
    const rows = this.db
      .prepare(
        `SELECT guild_id, user_id, rep_count, viso_points, streak_count, best_streak, last_daily_day, last_rep_given_at,
                voice_minutes, voice_progress_minutes, rep_card_message, rep_card_image_url, rep_card_image_data,
                rep_card_color_hex, daily_reminder_opt_in, last_daily_reminder_day, room_preset
         FROM users
         WHERE daily_reminder_opt_in = 1
           AND streak_count >= ?
           AND (last_daily_day IS NULL OR last_daily_day != ?)
           AND (last_daily_reminder_day IS NULL OR last_daily_reminder_day != ?)`,
      )
      .all(minStreak, today, today) as unknown as UserRow[];
    return Promise.resolve(rows.map((r) => this.mapUser(r)));
  }

  recordVoiceMinutes(params: {
    guildId: string;
    userId: string;
    minutes: number;
    intervalMinutes: number;
    rewardPoints: number;
    timestamp: number;
  }) {
    const { guildId, userId, minutes, intervalMinutes, rewardPoints, timestamp } = params;
    const result = this.runInTransaction(() => {
      const current = this.ensureUserSync(guildId, userId, timestamp);
      const safeInterval = Math.max(1, intervalMinutes);
      const totalVoiceMinutes = current.voice_minutes + minutes;
      const accumulated = current.voice_progress_minutes + minutes;
      const cycles = Math.floor(accumulated / safeInterval);
      const nextProgress = accumulated % safeInterval;
      const awardedPoints = cycles * Math.max(0, rewardPoints);

      this.db
        .prepare(
          `UPDATE users
           SET voice_minutes = ?, voice_progress_minutes = ?, viso_points = viso_points + ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(totalVoiceMinutes, nextProgress, awardedPoints, timestamp, guildId, userId);

      if (awardedPoints > 0) {
        this.db
          .prepare(
            `INSERT INTO point_transactions (guild_id, user_id, amount, reason, created_at)
             VALUES (?, ?, ?, ?, ?)`,
          )
          .run(guildId, userId, awardedPoints, 'voice_activity', timestamp);
      }

      const updated = this.ensureUserSync(guildId, userId, timestamp);
      return {
        voiceMinutes: updated.voice_minutes,
        voiceProgressMinutes: updated.voice_progress_minutes,
        awardedPoints,
        totalVisoPoints: updated.viso_points,
      };
    });

    return Promise.resolve(result);
  }

  getRecentRepLogs(guildId: string, userId: string, limit: number): Promise<RepLogEntry[]> {
    const rows = this.db
      .prepare(
        `SELECT from_user_id, to_user_id, reason, tag, source, created_at
         FROM rep_logs
         WHERE guild_id = ? AND to_user_id = ?
         ORDER BY created_at DESC LIMIT ?`,
      )
      .all(guildId, userId, limit) as unknown as Array<{
      from_user_id: string;
      to_user_id: string;
      reason: string | null;
      tag: RepTagKey | null;
      source: RepSource;
      created_at: number;
    }>;

    return Promise.resolve(
      rows.map((r) => ({
        fromUserId: r.from_user_id,
        toUserId: r.to_user_id,
        reason: r.reason,
        tag: r.tag,
        source: r.source,
        createdAt: r.created_at,
      })),
    );
  }

  getRepTagCounts(guildId: string, userId: string): Promise<Partial<Record<RepTagKey, number>>> {
    const rows = this.db
      .prepare(
        `SELECT tag, COUNT(*) AS cnt
         FROM rep_logs
         WHERE guild_id = ? AND to_user_id = ? AND tag IS NOT NULL
         GROUP BY tag`,
      )
      .all(guildId, userId) as unknown as Array<{ tag: RepTagKey; cnt: number }>;

    const counts: Partial<Record<RepTagKey, number>> = {};
    for (const row of rows) {
      counts[row.tag] = row.cnt;
    }
    return Promise.resolve(counts);
  }

  getRecentPointTransactions(
    guildId: string,
    userId: string,
    limit: number,
  ): Promise<PointTransactionEntry[]> {
    const rows = this.db
      .prepare(
        `SELECT amount, reason, created_at
         FROM point_transactions
         WHERE guild_id = ? AND user_id = ?
         ORDER BY created_at DESC LIMIT ?`,
      )
      .all(guildId, userId, limit) as unknown as Array<{
      amount: number;
      reason: string;
      created_at: number;
    }>;

    return Promise.resolve(
      rows.map((r) => ({
        amount: r.amount,
        reason: r.reason,
        createdAt: r.created_at,
      })),
    );
  }

  getLeaderboard(
    guildId: string,
    category: LeaderboardCategory,
    limit: number,
  ): Promise<LeaderboardEntry[]> {
    const orderClause =
      category === 'rep'
        ? 'rep_count DESC, viso_points DESC'
        : category === 'visopuan'
          ? 'viso_points DESC, rep_count DESC'
          : category === 'ses'
            ? 'voice_minutes DESC, viso_points DESC'
            : 'streak_count DESC, best_streak DESC';

    const rows = this.db
      .prepare(
        `SELECT user_id, rep_count, viso_points, streak_count, best_streak, voice_minutes
         FROM users WHERE guild_id = ?
         ORDER BY ${orderClause} LIMIT ?`,
      )
      .all(guildId, limit) as unknown as Array<{
      user_id: string;
      rep_count: number;
      viso_points: number;
      streak_count: number;
      best_streak: number;
      voice_minutes: number;
    }>;

    return Promise.resolve(
      rows.map((r) => ({
        userId: r.user_id,
        repCount: r.rep_count,
        visoPoints: r.viso_points,
        streakCount: r.streak_count,
        bestStreak: r.best_streak,
        voiceMinutes: r.voice_minutes,
      })),
    );
  }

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

    const result = this.runInTransaction<GiveRepResult>(() => {
      const giver = this.ensureUserSync(guildId, fromUserId, timestamp);

      if (giver.last_rep_given_at !== null) {
        const elapsed = timestamp - giver.last_rep_given_at;
        if (elapsed < giverCooldownMs) {
          return {
            ok: false,
            code: 'GIVER_COOLDOWN',
            remainingMs: giverCooldownMs - elapsed,
          };
        }
      }

      const lastPair = this.db
        .prepare(
          `SELECT created_at FROM rep_logs
           WHERE guild_id = ? AND from_user_id = ? AND to_user_id = ?
           ORDER BY created_at DESC LIMIT 1`,
        )
        .get(guildId, fromUserId, toUserId) as { created_at: number } | undefined;

      if (lastPair) {
        const pairElapsed = timestamp - lastPair.created_at;
        if (pairElapsed < targetCooldownMs) {
          return {
            ok: false,
            code: 'TARGET_COOLDOWN',
            remainingMs: targetCooldownMs - pairElapsed,
          };
        }
      }

      this.ensureUserSync(guildId, toUserId, timestamp);

      this.db
        .prepare(
          `UPDATE users SET last_rep_given_at = ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(timestamp, timestamp, guildId, fromUserId);

      this.db
        .prepare(
          `UPDATE users SET rep_count = rep_count + 1, viso_points = viso_points + ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(rewardPoints, timestamp, guildId, toUserId);

      this.db
        .prepare(
          `INSERT INTO rep_logs (guild_id, from_user_id, to_user_id, reason, tag, source, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(guildId, fromUserId, toUserId, reason, tag, source, timestamp);

      if (rewardPoints > 0) {
        this.db
          .prepare(
            `INSERT INTO point_transactions (guild_id, user_id, amount, reason, created_at)
             VALUES (?, ?, ?, ?, ?)`,
          )
          .run(guildId, toUserId, rewardPoints, `rep_received:${fromUserId}`, timestamp);
      }

      const updatedTarget = this.ensureUserSync(guildId, toUserId, timestamp);

      return {
        ok: true,
        awardedPoints: rewardPoints,
        recipientRepCount: updatedTarget.rep_count,
        recipientVisoPoints: updatedTarget.viso_points,
        reason,
        tag,
      };
    });

    return Promise.resolve(result);
  }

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

    const result = this.runInTransaction<ClaimDailyOutcome>(() => {
      const user = this.ensureUserSync(guildId, userId, timestamp);

      if (user.last_daily_day === today) {
        return {
          ok: false,
          code: 'ALREADY_CLAIMED',
          streakCount: user.streak_count,
        };
      }

      const newStreak = user.last_daily_day === yesterday ? user.streak_count + 1 : 1;
      const bestStreak = Math.max(user.best_streak, newStreak);
      const streakBonus = Math.min(maxStreakBonus, (newStreak - 1) * streakBonusPerDay);
      const milestoneBonus =
        newStreak > 0 && newStreak % milestoneIntervalDays === 0 ? milestoneBonusPoints : 0;
      const totalAwarded = basePoints + streakBonus + milestoneBonus;

      this.db
        .prepare(
          `UPDATE users
           SET viso_points = viso_points + ?, streak_count = ?, best_streak = ?, last_daily_day = ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(totalAwarded, newStreak, bestStreak, today, timestamp, guildId, userId);

      this.db
        .prepare(
          `INSERT INTO point_transactions (guild_id, user_id, amount, reason, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(guildId, userId, totalAwarded, `daily_streak:${newStreak}`, timestamp);

      const updated = this.ensureUserSync(guildId, userId, timestamp);

      return {
        ok: true,
        basePoints,
        streakBonus,
        milestoneBonus,
        totalAwarded,
        newStreak,
        bestStreak,
        totalVisoPoints: updated.viso_points,
      };
    });

    return Promise.resolve(result);
  }

  addVisoPoints(
    guildId: string,
    userId: string,
    amount: number,
    reason: string,
    timestamp: number,
  ): Promise<number> {
    const total = this.runInTransaction(() => {
      this.ensureUserSync(guildId, userId, timestamp);
      this.db
        .prepare(
          `UPDATE users SET viso_points = viso_points + ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(amount, timestamp, guildId, userId);

      this.db
        .prepare(
          `INSERT INTO point_transactions (guild_id, user_id, amount, reason, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(guildId, userId, amount, reason, timestamp);

      return this.ensureUserSync(guildId, userId, timestamp).viso_points;
    });
    return Promise.resolve(total);
  }

  spendVisoPoints(
    guildId: string,
    userId: string,
    amount: number,
    reason: string,
    timestamp: number,
  ): Promise<SpendPointsResult> {
    const res = this.runInTransaction<SpendPointsResult>(() => {
      const user = this.ensureUserSync(guildId, userId, timestamp);
      if (user.viso_points < amount) {
        return {
          ok: false,
          code: 'INSUFFICIENT_POINTS',
          currentBalance: user.viso_points,
          required: amount,
        };
      }

      this.db
        .prepare(
          `UPDATE users SET viso_points = viso_points - ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(amount, timestamp, guildId, userId);

      this.db
        .prepare(
          `INSERT INTO point_transactions (guild_id, user_id, amount, reason, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        )
        .run(guildId, userId, -amount, reason, timestamp);

      const updated = this.ensureUserSync(guildId, userId, timestamp);
      return { ok: true, newBalance: updated.viso_points };
    });
    return Promise.resolve(res);
  }

  adjustTestStats(
    guildId: string,
    userId: string,
    delta: { repDelta?: number; pointsDelta?: number },
    timestamp: number,
  ): Promise<UserProfile> {
    const profile = this.runInTransaction(() => {
      const user = this.ensureUserSync(guildId, userId, timestamp);
      const nextRep = Math.max(0, user.rep_count + (delta.repDelta ?? 0));
      const nextPoints = Math.max(0, user.viso_points + (delta.pointsDelta ?? 0));

      this.db
        .prepare(
          `UPDATE users SET rep_count = ?, viso_points = ?, updated_at = ?
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(nextRep, nextPoints, timestamp, guildId, userId);

      if (delta.pointsDelta && delta.pointsDelta !== 0) {
        this.db
          .prepare(
            `INSERT INTO point_transactions (guild_id, user_id, amount, reason, created_at)
             VALUES (?, ?, ?, ?, ?)`,
          )
          .run(guildId, userId, delta.pointsDelta, 'dev_test', timestamp);
      }

      return this.mapUser(this.ensureUserSync(guildId, userId, timestamp));
    });
    return Promise.resolve(profile);
  }

  resetDailyForTest(guildId: string, userId: string, timestamp: number): Promise<void> {
    this.runInTransaction(() => {
      this.ensureUserSync(guildId, userId, timestamp);
      this.db
        .prepare(
          `UPDATE users SET last_daily_day = NULL, updated_at = ?
           WHERE guild_id = ? AND user_id = ?`,
        )
        .run(timestamp, guildId, userId);
    });
    return Promise.resolve();
  }

  getRoomByChannel(channelId: string): Promise<PrivateRoom | null> {
    const row = this.db
      .prepare('SELECT * FROM private_rooms WHERE channel_id = ?')
      .get(channelId) as unknown as PrivateRoomRow | undefined;
    return Promise.resolve(row ? this.mapRoom(row) : null);
  }

  getRoomByOwner(guildId: string, ownerId: string): Promise<PrivateRoom | null> {
    const row = this.db
      .prepare('SELECT * FROM private_rooms WHERE guild_id = ? AND owner_id = ?')
      .get(guildId, ownerId) as unknown as PrivateRoomRow | undefined;
    return Promise.resolve(row ? this.mapRoom(row) : null);
  }

  getRoomsByModerator(guildId: string, userId: string): Promise<PrivateRoom[]> {
    const rows = this.db
      .prepare('SELECT * FROM private_rooms WHERE guild_id = ? ORDER BY expires_at ASC')
      .all(guildId) as unknown as PrivateRoomRow[];
    return Promise.resolve(
      rows.map((r) => this.mapRoom(r)).filter((room) => room.moderatorUserIds.includes(userId)),
    );
  }

  getAllRooms(): Promise<PrivateRoom[]> {
    const rows = this.db
      .prepare('SELECT * FROM private_rooms ORDER BY expires_at ASC')
      .all() as unknown as PrivateRoomRow[];
    return Promise.resolve(rows.map((r) => this.mapRoom(r)));
  }

  insertRoom(room: PrivateRoom): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO private_rooms (
           channel_id, guild_id, owner_id, channel_name, user_limit,
           is_locked, is_hidden, banned_user_ids, allowed_user_ids, moderator_user_ids,
           control_message_id, expires_at, expiry_warned, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        room.channelId,
        room.guildId,
        room.ownerId,
        room.channelName,
        room.userLimit,
        room.isLocked ? 1 : 0,
        room.isHidden ? 1 : 0,
        JSON.stringify(room.bannedUserIds),
        JSON.stringify(room.allowedUserIds),
        JSON.stringify(room.moderatorUserIds),
        room.controlMessageId,
        room.expiresAt,
        room.expiryWarned ? 1 : 0,
        room.createdAt,
        room.updatedAt,
      );
    return Promise.resolve();
  }

  updateRoom(room: PrivateRoom): Promise<void> {
    this.db
      .prepare(
        `UPDATE private_rooms
         SET owner_id = ?, channel_name = ?, user_limit = ?,
             is_locked = ?, is_hidden = ?, banned_user_ids = ?,
             allowed_user_ids = ?, moderator_user_ids = ?, control_message_id = ?,
             expires_at = ?, expiry_warned = ?, updated_at = ?
         WHERE channel_id = ?`,
      )
      .run(
        room.ownerId,
        room.channelName,
        room.userLimit,
        room.isLocked ? 1 : 0,
        room.isHidden ? 1 : 0,
        JSON.stringify(room.bannedUserIds),
        JSON.stringify(room.allowedUserIds),
        JSON.stringify(room.moderatorUserIds),
        room.controlMessageId,
        room.expiresAt,
        room.expiryWarned ? 1 : 0,
        room.updatedAt,
        room.channelId,
      );
    return Promise.resolve();
  }

  deleteRoomRecord(channelId: string): Promise<void> {
    this.db.prepare('DELETE FROM private_rooms WHERE channel_id = ?').run(channelId);
    return Promise.resolve();
  }

  seedShopItems(items: ShopItem[]): Promise<void> {
    const stmt = this.db.prepare(
      `INSERT OR IGNORE INTO shop_items (
         guild_id, item_key, category, name, description, emoji,
         price, duration_days, role_id, perm_key, enabled, sort_order
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const item of items) {
      stmt.run(
        item.guildId,
        item.itemKey,
        item.category,
        item.name,
        item.description,
        item.emoji,
        item.price,
        item.durationDays,
        item.roleId,
        item.permKey,
        item.enabled ? 1 : 0,
        item.sortOrder,
      );
    }
    return Promise.resolve();
  }

  upsertShopItem(item: ShopItem): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO shop_items (
           guild_id, item_key, category, name, description, emoji,
           price, duration_days, role_id, perm_key, enabled, sort_order
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (guild_id, item_key) DO UPDATE SET
           category = excluded.category,
           name = excluded.name,
           description = excluded.description,
           emoji = excluded.emoji,
           price = excluded.price,
           duration_days = excluded.duration_days,
           role_id = excluded.role_id,
           perm_key = excluded.perm_key,
           enabled = excluded.enabled,
           sort_order = excluded.sort_order`,
      )
      .run(
        item.guildId,
        item.itemKey,
        item.category,
        item.name,
        item.description,
        item.emoji,
        item.price,
        item.durationDays,
        item.roleId,
        item.permKey,
        item.enabled ? 1 : 0,
        item.sortOrder,
      );
    return Promise.resolve();
  }

  getShopItems(guildId: string, includeDisabled: boolean): Promise<ShopItem[]> {
    const sql = includeDisabled
      ? 'SELECT * FROM shop_items WHERE guild_id = ? ORDER BY sort_order ASC, name ASC'
      : 'SELECT * FROM shop_items WHERE guild_id = ? AND enabled = 1 ORDER BY sort_order ASC, name ASC';
    const rows = this.db.prepare(sql).all(guildId) as unknown as ShopItemRow[];
    return Promise.resolve(rows.map((r) => this.mapShopItem(r)));
  }

  getShopItem(guildId: string, itemKey: string): Promise<ShopItem | null> {
    const row = this.db
      .prepare('SELECT * FROM shop_items WHERE guild_id = ? AND item_key = ?')
      .get(guildId, itemKey) as unknown as ShopItemRow | undefined;
    return Promise.resolve(row ? this.mapShopItem(row) : null);
  }

  getActivePurchases(guildId: string, userId: string): Promise<UserPurchase[]> {
    const rows = this.db
      .prepare(
        `SELECT * FROM user_purchases
         WHERE guild_id = ? AND user_id = ? AND active = 1
         ORDER BY created_at DESC`,
      )
      .all(guildId, userId) as unknown as UserPurchaseRow[];
    return Promise.resolve(rows.map((r) => this.mapPurchase(r)));
  }

  getActivePurchaseByItem(
    guildId: string,
    userId: string,
    itemKey: string,
  ): Promise<UserPurchase | null> {
    const row = this.db
      .prepare(
        `SELECT * FROM user_purchases
         WHERE guild_id = ? AND user_id = ? AND item_key = ? AND active = 1
         ORDER BY id DESC LIMIT 1`,
      )
      .get(guildId, userId, itemKey) as unknown as UserPurchaseRow | undefined;
    return Promise.resolve(row ? this.mapPurchase(row) : null);
  }

  getPurchaseById(id: string): Promise<UserPurchase | null> {
    const numericId = Number(id);
    if (!Number.isInteger(numericId)) return Promise.resolve(null);
    const row = this.db
      .prepare('SELECT * FROM user_purchases WHERE id = ?')
      .get(numericId) as unknown as UserPurchaseRow | undefined;
    return Promise.resolve(row ? this.mapPurchase(row) : null);
  }

  getAllExpirableActivePurchases(): Promise<UserPurchase[]> {
    const rows = this.db
      .prepare('SELECT * FROM user_purchases WHERE active = 1 AND expires_at IS NOT NULL')
      .all() as unknown as UserPurchaseRow[];
    return Promise.resolve(rows.map((r) => this.mapPurchase(r)));
  }

  createPurchase(purchase: Omit<UserPurchase, 'id'>): Promise<UserPurchase> {
    const res = this.db
      .prepare(
        `INSERT INTO user_purchases (
           guild_id, user_id, item_key, category, role_id, channel_id, perm_key,
           expires_at, active, auto_renew, expiry_warned_at, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        purchase.guildId,
        purchase.userId,
        purchase.itemKey,
        purchase.category,
        purchase.roleId,
        purchase.channelId,
        purchase.permKey,
        purchase.expiresAt,
        purchase.active ? 1 : 0,
        purchase.autoRenew ? 1 : 0,
        purchase.expiryWarnedAt,
        purchase.createdAt,
      );

    return Promise.resolve({
      ...purchase,
      id: String(res.lastInsertRowid),
    });
  }

  extendPurchase(id: string, expiresAt: number): Promise<void> {
    const numericId = Number(id);
    if (Number.isInteger(numericId)) {
      this.db
        .prepare('UPDATE user_purchases SET expires_at = ?, expiry_warned_at = NULL WHERE id = ?')
        .run(expiresAt, numericId);
    }
    return Promise.resolve();
  }

  updatePurchaseMeta(
    id: string,
    patch: { autoRenew?: boolean; expiryWarnedAt?: number | null },
  ): Promise<void> {
    const numericId = Number(id);
    if (!Number.isInteger(numericId)) return Promise.resolve();
    if (patch.autoRenew !== undefined) {
      this.db
        .prepare('UPDATE user_purchases SET auto_renew = ? WHERE id = ?')
        .run(patch.autoRenew ? 1 : 0, numericId);
    }
    if (patch.expiryWarnedAt !== undefined) {
      this.db
        .prepare('UPDATE user_purchases SET expiry_warned_at = ? WHERE id = ?')
        .run(patch.expiryWarnedAt, numericId);
    }
    return Promise.resolve();
  }

  deactivatePurchase(id: string): Promise<void> {
    const numericId = Number(id);
    if (Number.isInteger(numericId)) {
      this.db.prepare('UPDATE user_purchases SET active = 0 WHERE id = ?').run(numericId);
    }
    return Promise.resolve();
  }

  getStarboardEntry(guildId: string, sourceMessageId: string): Promise<StarboardEntry | null> {
    const row = this.db
      .prepare(
        `SELECT guild_id, source_channel_id, source_message_id, starboard_message_id,
                author_id, star_count, rewarded, created_at, updated_at
         FROM starboard_entries
         WHERE guild_id = ? AND source_message_id = ?`,
      )
      .get(guildId, sourceMessageId) as
      | {
          guild_id: string;
          source_channel_id: string;
          source_message_id: string;
          starboard_message_id: string;
          author_id: string;
          star_count: number;
          rewarded: number;
          created_at: number;
          updated_at: number;
        }
      | undefined;

    if (!row) return Promise.resolve(null);
    return Promise.resolve({
      guildId: row.guild_id,
      sourceChannelId: row.source_channel_id,
      sourceMessageId: row.source_message_id,
      starboardMessageId: row.starboard_message_id,
      authorId: row.author_id,
      starCount: row.star_count,
      rewarded: row.rewarded === 1,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }

  upsertStarboardEntry(entry: StarboardEntry): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO starboard_entries (
           guild_id, source_channel_id, source_message_id, starboard_message_id,
           author_id, star_count, rewarded, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (guild_id, source_message_id) DO UPDATE SET
           starboard_message_id = excluded.starboard_message_id,
           star_count = excluded.star_count,
           rewarded = excluded.rewarded,
           updated_at = excluded.updated_at`,
      )
      .run(
        entry.guildId,
        entry.sourceChannelId,
        entry.sourceMessageId,
        entry.starboardMessageId,
        entry.authorId,
        entry.starCount,
        entry.rewarded ? 1 : 0,
        entry.createdAt,
        entry.updatedAt,
      );
    return Promise.resolve();
  }

  deleteStarboardEntry(guildId: string, sourceMessageId: string): Promise<void> {
    this.db
      .prepare('DELETE FROM starboard_entries WHERE guild_id = ? AND source_message_id = ?')
      .run(guildId, sourceMessageId);
    return Promise.resolve();
  }

  incrementWeeklyStat(params: {
    guildId: string;
    weekKey: string;
    userId: string;
    field: WeeklyCategory;
    delta: number;
    timestamp: number;
  }): Promise<void> {
    const columnMap: Record<WeeklyCategory, string> = {
      messages: 'messages',
      voiceMinutes: 'voice_minutes',
      repCount: 'rep_count',
      eventWins: 'event_wins',
    };
    const col = columnMap[params.field];
    this.db
      .prepare(
        `INSERT INTO weekly_stats (guild_id, week_key, user_id, ${col}, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (guild_id, week_key, user_id) DO UPDATE SET
           ${col} = weekly_stats.${col} + excluded.${col},
           updated_at = excluded.updated_at`,
      )
      .run(params.guildId, params.weekKey, params.userId, params.delta, params.timestamp);
    return Promise.resolve();
  }

  getWeeklyTop(
    guildId: string,
    weekKey: string,
    field: WeeklyCategory,
    limit: number,
  ): Promise<WeeklyUserStats[]> {
    const columnMap: Record<WeeklyCategory, string> = {
      messages: 'messages',
      voiceMinutes: 'voice_minutes',
      repCount: 'rep_count',
      eventWins: 'event_wins',
    };
    const col = columnMap[field];
    const rows = this.db
      .prepare(
        `SELECT guild_id, week_key, user_id, messages, voice_minutes, rep_count, event_wins, updated_at
         FROM weekly_stats
         WHERE guild_id = ? AND week_key = ? AND ${col} > 0
         ORDER BY ${col} DESC, updated_at ASC
         LIMIT ?`,
      )
      .all(guildId, weekKey, limit) as unknown as Array<{
      guild_id: string;
      week_key: string;
      user_id: string;
      messages: number;
      voice_minutes: number;
      rep_count: number;
      event_wins: number;
      updated_at: number;
    }>;

    return Promise.resolve(
      rows.map((r) => ({
        guildId: r.guild_id,
        weekKey: r.week_key,
        userId: r.user_id,
        messages: r.messages,
        voiceMinutes: r.voice_minutes,
        repCount: r.rep_count,
        eventWins: r.event_wins,
        updatedAt: r.updated_at,
      })),
    );
  }

  getWeeklyUserStats(
    guildId: string,
    weekKey: string,
    userId: string,
  ): Promise<WeeklyUserStats | null> {
    const row = this.db
      .prepare(
        `SELECT guild_id, week_key, user_id, messages, voice_minutes, rep_count, event_wins, updated_at
         FROM weekly_stats
         WHERE guild_id = ? AND week_key = ? AND user_id = ?`,
      )
      .get(guildId, weekKey, userId) as
      | {
          guild_id: string;
          week_key: string;
          user_id: string;
          messages: number;
          voice_minutes: number;
          rep_count: number;
          event_wins: number;
          updated_at: number;
        }
      | undefined;

    if (!row) return Promise.resolve(null);
    return Promise.resolve({
      guildId: row.guild_id,
      weekKey: row.week_key,
      userId: row.user_id,
      messages: row.messages,
      voiceMinutes: row.voice_minutes,
      repCount: row.rep_count,
      eventWins: row.event_wins,
      updatedAt: row.updated_at,
    });
  }

  getGazetteConfig(guildId: string): Promise<GazetteConfig | null> {
    const row = this.db.prepare('SELECT * FROM gazette_configs WHERE guild_id = ?').get(guildId) as
      | {
          guild_id: string;
          enabled: number;
          channel_id: string | null;
          mention_role_id: string | null;
          paper_name: string;
          subtitle: string;
          accent_color_hex: string;
          tone: string;
          banner_url: string | null;
          footer_text: string | null;
          publish_weekday: number;
          publish_hour: number;
          reward_points: number;
          mention_winners: number;
          show_server_stats: number;
          enabled_categories: string;
          category_overrides: string;
          custom_stories: string;
          issue_number: number;
          last_published_week: string | null;
          updated_at: number;
        }
      | undefined;

    if (!row) return Promise.resolve(null);

    let enabledCategories: GazetteCategoryKey[] = [];
    try {
      const parsed = JSON.parse(row.enabled_categories) as unknown;
      if (Array.isArray(parsed)) {
        enabledCategories = parsed.filter((x): x is GazetteCategoryKey => typeof x === 'string');
      }
    } catch {
      enabledCategories = [];
    }

    let categoryOverrides: Partial<Record<GazetteCategoryKey, GazetteCategoryOverride>> = {};
    try {
      const parsed = JSON.parse(row.category_overrides) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        categoryOverrides = parsed;
      }
    } catch {
      categoryOverrides = {};
    }

    let customStories: GazetteCustomStory[] = [];
    try {
      const parsed = JSON.parse(row.custom_stories) as unknown;
      if (Array.isArray(parsed)) {
        customStories = parsed as GazetteCustomStory[];
      }
    } catch {
      customStories = [];
    }

    const tone: GazetteTone = row.tone === 'resmi' || row.tone === 'kaos' ? row.tone : 'magazin';

    return Promise.resolve({
      guildId: row.guild_id,
      enabled: row.enabled === 1,
      channelId: row.channel_id,
      mentionRoleId: row.mention_role_id,
      paperName: row.paper_name,
      subtitle: row.subtitle,
      accentColorHex: row.accent_color_hex,
      tone,
      bannerUrl: row.banner_url,
      footerText: row.footer_text,
      publishWeekday: row.publish_weekday,
      publishHour: row.publish_hour,
      rewardPoints: row.reward_points,
      mentionWinners: row.mention_winners === 1,
      showServerStats: row.show_server_stats === 1,
      enabledCategories,
      categoryOverrides,
      customStories,
      issueNumber: row.issue_number,
      lastPublishedWeek: row.last_published_week,
      updatedAt: row.updated_at,
    });
  }

  upsertGazetteConfig(config: GazetteConfig): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO gazette_configs (
           guild_id, enabled, channel_id, mention_role_id, paper_name, subtitle,
           accent_color_hex, tone, banner_url, footer_text, publish_weekday, publish_hour,
           reward_points, mention_winners, show_server_stats, enabled_categories,
           category_overrides, custom_stories, issue_number, last_published_week, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (guild_id) DO UPDATE SET
           enabled = excluded.enabled,
           channel_id = excluded.channel_id,
           mention_role_id = excluded.mention_role_id,
           paper_name = excluded.paper_name,
           subtitle = excluded.subtitle,
           accent_color_hex = excluded.accent_color_hex,
           tone = excluded.tone,
           banner_url = excluded.banner_url,
           footer_text = excluded.footer_text,
           publish_weekday = excluded.publish_weekday,
           publish_hour = excluded.publish_hour,
           reward_points = excluded.reward_points,
           mention_winners = excluded.mention_winners,
           show_server_stats = excluded.show_server_stats,
           enabled_categories = excluded.enabled_categories,
           category_overrides = excluded.category_overrides,
           custom_stories = excluded.custom_stories,
           issue_number = excluded.issue_number,
           last_published_week = excluded.last_published_week,
           updated_at = excluded.updated_at`,
      )
      .run(
        config.guildId,
        config.enabled ? 1 : 0,
        config.channelId,
        config.mentionRoleId,
        config.paperName,
        config.subtitle,
        config.accentColorHex,
        config.tone,
        config.bannerUrl,
        config.footerText,
        config.publishWeekday,
        config.publishHour,
        config.rewardPoints,
        config.mentionWinners ? 1 : 0,
        config.showServerStats ? 1 : 0,
        JSON.stringify(config.enabledCategories),
        JSON.stringify(config.categoryOverrides),
        JSON.stringify(config.customStories),
        config.issueNumber,
        config.lastPublishedWeek,
        config.updatedAt,
      );
    return Promise.resolve();
  }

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
  }): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO gazette_weekly_metrics (
           guild_id, week_key, user_id, messages, total_chars, night_messages,
           night_voice_minutes, longest_voice_session_minutes, replies_received,
           reactions_given, starboard_count, rep_count, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (guild_id, week_key, user_id) DO UPDATE SET
           messages = gazette_weekly_metrics.messages + excluded.messages,
           total_chars = gazette_weekly_metrics.total_chars + excluded.total_chars,
           night_messages = gazette_weekly_metrics.night_messages + excluded.night_messages,
           night_voice_minutes = gazette_weekly_metrics.night_voice_minutes + excluded.night_voice_minutes,
           longest_voice_session_minutes = MAX(
             gazette_weekly_metrics.longest_voice_session_minutes,
             excluded.longest_voice_session_minutes
           ),
           replies_received = gazette_weekly_metrics.replies_received + excluded.replies_received,
           reactions_given = gazette_weekly_metrics.reactions_given + excluded.reactions_given,
           starboard_count = gazette_weekly_metrics.starboard_count + excluded.starboard_count,
           rep_count = gazette_weekly_metrics.rep_count + excluded.rep_count,
           updated_at = excluded.updated_at`,
      )
      .run(
        params.guildId,
        params.weekKey,
        params.userId,
        params.messagesDelta ?? 0,
        params.charsDelta ?? 0,
        params.nightMessagesDelta ?? 0,
        params.nightVoiceMinutesDelta ?? 0,
        params.voiceSessionMinutes ?? 0,
        params.repliesReceivedDelta ?? 0,
        params.reactionsGivenDelta ?? 0,
        params.starboardDelta ?? 0,
        params.repDelta ?? 0,
        params.timestamp,
      );
    return Promise.resolve();
  }

  incrementGazettePair(params: {
    guildId: string;
    weekKey: string;
    userA: string;
    userB: string;
    replyDelta?: number;
    repDelta?: number;
    scoreDelta: number;
    timestamp: number;
  }): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO gazette_weekly_pairs (
           guild_id, week_key, user_a, user_b, reply_count, rep_count, score, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (guild_id, week_key, user_a, user_b) DO UPDATE SET
           reply_count = gazette_weekly_pairs.reply_count + excluded.reply_count,
           rep_count = gazette_weekly_pairs.rep_count + excluded.rep_count,
           score = gazette_weekly_pairs.score + excluded.score,
           updated_at = excluded.updated_at`,
      )
      .run(
        params.guildId,
        params.weekKey,
        params.userA,
        params.userB,
        params.replyDelta ?? 0,
        params.repDelta ?? 0,
        params.scoreDelta,
        params.timestamp,
      );
    return Promise.resolve();
  }

  getGazetteWeekMetrics(guildId: string, weekKey: string): Promise<GazetteUserMetrics[]> {
    const rows = this.db
      .prepare(
        `SELECT guild_id, week_key, user_id, messages, total_chars, night_messages,
                night_voice_minutes, longest_voice_session_minutes, replies_received,
                reactions_given, starboard_count, rep_count, updated_at
         FROM gazette_weekly_metrics
         WHERE guild_id = ? AND week_key = ?`,
      )
      .all(guildId, weekKey) as unknown as Array<{
      guild_id: string;
      week_key: string;
      user_id: string;
      messages: number;
      total_chars: number;
      night_messages: number;
      night_voice_minutes: number;
      longest_voice_session_minutes: number;
      replies_received: number;
      reactions_given: number;
      starboard_count: number;
      rep_count: number;
      updated_at: number;
    }>;

    return Promise.resolve(
      rows.map((r) => ({
        guildId: r.guild_id,
        weekKey: r.week_key,
        userId: r.user_id,
        messages: r.messages,
        totalChars: r.total_chars,
        nightMessages: r.night_messages,
        nightVoiceMinutes: r.night_voice_minutes,
        longestVoiceSessionMinutes: r.longest_voice_session_minutes,
        repliesReceived: r.replies_received,
        reactionsGiven: r.reactions_given,
        starboardCount: r.starboard_count,
        repCount: r.rep_count,
        updatedAt: r.updated_at,
      })),
    );
  }

  getGazetteWeekPairs(
    guildId: string,
    weekKey: string,
    limit: number,
  ): Promise<GazettePairMetrics[]> {
    const rows = this.db
      .prepare(
        `SELECT guild_id, week_key, user_a, user_b, reply_count, rep_count, score, updated_at
         FROM gazette_weekly_pairs
         WHERE guild_id = ? AND week_key = ? AND score > 0
         ORDER BY score DESC, updated_at ASC
         LIMIT ?`,
      )
      .all(guildId, weekKey, limit) as unknown as Array<{
      guild_id: string;
      week_key: string;
      user_a: string;
      user_b: string;
      reply_count: number;
      rep_count: number;
      score: number;
      updated_at: number;
    }>;

    return Promise.resolve(
      rows.map((r) => ({
        guildId: r.guild_id,
        weekKey: r.week_key,
        userA: r.user_a,
        userB: r.user_b,
        replyCount: r.reply_count,
        repCount: r.rep_count,
        score: r.score,
        updatedAt: r.updated_at,
      })),
    );
  }

  saveGazetteArchive(edition: GazetteArchivedEdition): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO gazette_editions (
           guild_id, issue_number, week_key, paper_name, subtitle, accent_color_hex,
           tone, banner_url, footer_text, show_server_stats, awards_json, summary_json,
           custom_stories_json, published_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (guild_id, issue_number) DO UPDATE SET
           week_key = excluded.week_key,
           paper_name = excluded.paper_name,
           subtitle = excluded.subtitle,
           accent_color_hex = excluded.accent_color_hex,
           tone = excluded.tone,
           banner_url = excluded.banner_url,
           footer_text = excluded.footer_text,
           show_server_stats = excluded.show_server_stats,
           awards_json = excluded.awards_json,
           summary_json = excluded.summary_json,
           custom_stories_json = excluded.custom_stories_json,
           published_at = excluded.published_at`,
      )
      .run(
        edition.guildId,
        edition.issueNumber,
        edition.weekKey,
        edition.paperName,
        edition.subtitle,
        edition.accentColorHex,
        edition.tone,
        edition.bannerUrl,
        edition.footerText,
        edition.showServerStats ? 1 : 0,
        JSON.stringify(edition.awards),
        JSON.stringify(edition.summary),
        JSON.stringify(edition.customStories),
        edition.publishedAt,
      );
    return Promise.resolve();
  }

  getGazetteArchiveList(guildId: string, limit = 25): Promise<GazetteArchivedEdition[]> {
    const rows = this.db
      .prepare(
        `SELECT guild_id, issue_number, week_key, paper_name, subtitle, accent_color_hex,
                tone, banner_url, footer_text, show_server_stats, awards_json, summary_json,
                custom_stories_json, published_at
         FROM gazette_editions
         WHERE guild_id = ?
         ORDER BY issue_number DESC
         LIMIT ?`,
      )
      .all(guildId, limit) as unknown as Array<{
      guild_id: string;
      issue_number: number;
      week_key: string;
      paper_name: string;
      subtitle: string;
      accent_color_hex: string;
      tone: string;
      banner_url: string | null;
      footer_text: string | null;
      show_server_stats: number;
      awards_json: string;
      summary_json: string;
      custom_stories_json: string;
      published_at: number;
    }>;

    return Promise.resolve(
      rows.map((row) => {
        let awards: GazetteArchivedAward[] = [];
        try {
          const parsed = JSON.parse(row.awards_json) as unknown;
          if (Array.isArray(parsed)) awards = parsed as GazetteArchivedAward[];
        } catch {
          awards = [];
        }

        let summary: GazetteArchivedSummary = {
          totalMessages: 0,
          totalNightMessages: 0,
          totalReps: 0,
          totalStarboards: 0,
          activeMembers: 0,
          longestSessionMinutes: 0,
        };
        try {
          const parsed = JSON.parse(row.summary_json) as unknown;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            summary = { ...summary, ...(parsed as Partial<GazetteArchivedSummary>) };
          }
        } catch {
          // keep default
        }

        let customStories: GazetteCustomStory[] = [];
        try {
          const parsed = JSON.parse(row.custom_stories_json) as unknown;
          if (Array.isArray(parsed)) customStories = parsed as GazetteCustomStory[];
        } catch {
          customStories = [];
        }

        const tone: GazetteTone =
          row.tone === 'resmi' || row.tone === 'kaos' ? row.tone : 'magazin';

        return {
          guildId: row.guild_id,
          issueNumber: row.issue_number,
          weekKey: row.week_key,
          paperName: row.paper_name,
          subtitle: row.subtitle,
          accentColorHex: row.accent_color_hex,
          tone,
          bannerUrl: row.banner_url,
          footerText: row.footer_text,
          showServerStats: row.show_server_stats === 1,
          awards,
          summary,
          customStories,
          publishedAt: row.published_at,
        };
      }),
    );
  }

  getBlindBuddyConfig(guildId: string): Promise<BlindBuddyConfig | null> {
    const row = this.db
      .prepare('SELECT * FROM blind_buddy_configs WHERE guild_id = ?')
      .get(guildId) as
      | {
          guild_id: string;
          enabled: number;
          channel_id: string | null;
          reward_points: number;
          pair_weekday: number;
          pair_hour: number;
          last_paired_week: string | null;
          updated_at: number;
        }
      | undefined;

    if (!row) return Promise.resolve(null);
    return Promise.resolve({
      guildId: row.guild_id,
      enabled: row.enabled === 1,
      channelId: row.channel_id,
      rewardPoints: row.reward_points,
      pairWeekday: row.pair_weekday,
      pairHour: row.pair_hour,
      lastPairedWeek: row.last_paired_week,
      updatedAt: row.updated_at,
    });
  }

  upsertBlindBuddyConfig(config: BlindBuddyConfig): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO blind_buddy_configs (
           guild_id, enabled, channel_id, reward_points, pair_weekday, pair_hour, last_paired_week, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (guild_id) DO UPDATE SET
           enabled = excluded.enabled,
           channel_id = excluded.channel_id,
           reward_points = excluded.reward_points,
           pair_weekday = excluded.pair_weekday,
           pair_hour = excluded.pair_hour,
           last_paired_week = excluded.last_paired_week,
           updated_at = excluded.updated_at`,
      )
      .run(
        config.guildId,
        config.enabled ? 1 : 0,
        config.channelId,
        config.rewardPoints,
        config.pairWeekday,
        config.pairHour,
        config.lastPairedWeek,
        config.updatedAt,
      );
    return Promise.resolve();
  }

  getBlindBuddyWeek(guildId: string, weekKey: string): Promise<BlindBuddyWeekState | null> {
    const row = this.db
      .prepare('SELECT * FROM blind_buddy_weeks WHERE guild_id = ? AND week_key = ?')
      .get(guildId, weekKey) as
      | {
          guild_id: string;
          week_key: string;
          signup_user_ids: string;
          pairs_json: string;
          updated_at: number;
        }
      | undefined;

    if (!row) return Promise.resolve(null);

    let pairs: BlindBuddyPair[] = [];
    try {
      const parsed = JSON.parse(row.pairs_json) as unknown;
      if (Array.isArray(parsed)) pairs = parsed as BlindBuddyPair[];
    } catch {
      pairs = [];
    }

    return Promise.resolve({
      guildId: row.guild_id,
      weekKey: row.week_key,
      signupUserIds: parseIdList(row.signup_user_ids),
      pairs,
      updatedAt: row.updated_at,
    });
  }

  upsertBlindBuddyWeek(state: BlindBuddyWeekState): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO blind_buddy_weeks (guild_id, week_key, signup_user_ids, pairs_json, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (guild_id, week_key) DO UPDATE SET
           signup_user_ids = excluded.signup_user_ids,
           pairs_json = excluded.pairs_json,
           updated_at = excluded.updated_at`,
      )
      .run(
        state.guildId,
        state.weekKey,
        JSON.stringify(state.signupUserIds),
        JSON.stringify(state.pairs),
        state.updatedAt,
      );
    return Promise.resolve();
  }

  getVibeCheckConfig(guildId: string): Promise<VibeCheckConfig | null> {
    const row = this.db
      .prepare('SELECT * FROM vibe_check_configs WHERE guild_id = ?')
      .get(guildId) as
      | {
          guild_id: string;
          enabled: number;
          channel_id: string | null;
          hour: number;
          minute: number;
          reward_points: number;
          last_posted_day: string | null;
          updated_at: number;
        }
      | undefined;

    if (!row) return Promise.resolve(null);
    return Promise.resolve({
      guildId: row.guild_id,
      enabled: row.enabled === 1,
      channelId: row.channel_id,
      hour: row.hour,
      minute: row.minute,
      rewardPoints: row.reward_points,
      lastPostedDay: row.last_posted_day,
      updatedAt: row.updated_at,
    });
  }

  upsertVibeCheckConfig(config: VibeCheckConfig): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO vibe_check_configs (
           guild_id, enabled, channel_id, hour, minute, reward_points, last_posted_day, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (guild_id) DO UPDATE SET
           enabled = excluded.enabled,
           channel_id = excluded.channel_id,
           hour = excluded.hour,
           minute = excluded.minute,
           reward_points = excluded.reward_points,
           last_posted_day = excluded.last_posted_day,
           updated_at = excluded.updated_at`,
      )
      .run(
        config.guildId,
        config.enabled ? 1 : 0,
        config.channelId,
        config.hour,
        config.minute,
        config.rewardPoints,
        config.lastPostedDay,
        config.updatedAt,
      );
    return Promise.resolve();
  }

  getVibeCheckDay(guildId: string, dayKey: string): Promise<VibeCheckDayState | null> {
    const row = this.db
      .prepare('SELECT * FROM vibe_check_days WHERE guild_id = ? AND day_key = ?')
      .get(guildId, dayKey) as
      | {
          guild_id: string;
          day_key: string;
          channel_id: string | null;
          message_id: string | null;
          votes_json: string;
          rewarded_user_ids: string;
          updated_at: number;
        }
      | undefined;

    if (!row) return Promise.resolve(null);

    let votes: Record<string, VibeMoodKey> = {};
    try {
      const parsed = JSON.parse(row.votes_json) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        votes = parsed as Record<string, VibeMoodKey>;
      }
    } catch {
      votes = {};
    }

    return Promise.resolve({
      guildId: row.guild_id,
      dayKey: row.day_key,
      channelId: row.channel_id,
      messageId: row.message_id,
      votes,
      rewardedUserIds: parseIdList(row.rewarded_user_ids),
      updatedAt: row.updated_at,
    });
  }

  upsertVibeCheckDay(state: VibeCheckDayState): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO vibe_check_days (
           guild_id, day_key, channel_id, message_id, votes_json, rewarded_user_ids, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (guild_id, day_key) DO UPDATE SET
           channel_id = excluded.channel_id,
           message_id = excluded.message_id,
           votes_json = excluded.votes_json,
           rewarded_user_ids = excluded.rewarded_user_ids,
           updated_at = excluded.updated_at`,
      )
      .run(
        state.guildId,
        state.dayKey,
        state.channelId,
        state.messageId,
        JSON.stringify(state.votes),
        JSON.stringify(state.rewardedUserIds),
        state.updatedAt,
      );
    return Promise.resolve();
  }

  private mapWordlePlay(row: {
    guild_id: string;
    day_key: string;
    user_id: string;
    guesses_json: string;
    status: string;
    attempts: number;
    reward_points: number;
    shared: number;
    started_at: number;
    finished_at: number | null;
    updated_at: number;
  }): WordlePlay {
    const status: WordlePlayStatus =
      row.status === 'won' || row.status === 'lost' ? row.status : 'playing';
    return {
      guildId: row.guild_id,
      dayKey: row.day_key,
      userId: row.user_id,
      guesses: parseIdList(row.guesses_json),
      status,
      attempts: row.attempts,
      rewardPoints: row.reward_points,
      shared: row.shared === 1,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      updatedAt: row.updated_at,
    };
  }

  getWordleConfig(guildId: string): Promise<WordleConfig | null> {
    const row = this.db.prepare('SELECT * FROM wordle_configs WHERE guild_id = ?').get(guildId) as
      | {
          guild_id: string;
          enabled: number;
          channel_id: string | null;
          post_hour: number;
          base_reward_points: number;
          last_posted_day: string | null;
          updated_at: number;
        }
      | undefined;

    if (!row) return Promise.resolve(null);
    return Promise.resolve({
      guildId: row.guild_id,
      enabled: row.enabled === 1,
      channelId: row.channel_id,
      postHour: row.post_hour,
      baseRewardPoints: row.base_reward_points,
      lastPostedDay: row.last_posted_day,
      updatedAt: row.updated_at,
    });
  }

  upsertWordleConfig(config: WordleConfig): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO wordle_configs (
           guild_id, enabled, channel_id, post_hour, base_reward_points, last_posted_day, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (guild_id) DO UPDATE SET
           enabled = excluded.enabled,
           channel_id = excluded.channel_id,
           post_hour = excluded.post_hour,
           base_reward_points = excluded.base_reward_points,
           last_posted_day = excluded.last_posted_day,
           updated_at = excluded.updated_at`,
      )
      .run(
        config.guildId,
        config.enabled ? 1 : 0,
        config.channelId,
        config.postHour,
        config.baseRewardPoints,
        config.lastPostedDay,
        config.updatedAt,
      );
    return Promise.resolve();
  }

  getWordlePlay(guildId: string, dayKey: string, userId: string): Promise<WordlePlay | null> {
    const row = this.db
      .prepare('SELECT * FROM wordle_plays WHERE guild_id = ? AND day_key = ? AND user_id = ?')
      .get(guildId, dayKey, userId) as
      | {
          guild_id: string;
          day_key: string;
          user_id: string;
          guesses_json: string;
          status: string;
          attempts: number;
          reward_points: number;
          shared: number;
          started_at: number;
          finished_at: number | null;
          updated_at: number;
        }
      | undefined;
    return Promise.resolve(row ? this.mapWordlePlay(row) : null);
  }

  upsertWordlePlay(play: WordlePlay): Promise<void> {
    this.db
      .prepare(
        `INSERT INTO wordle_plays (
           guild_id, day_key, user_id, guesses_json, status, attempts,
           reward_points, shared, started_at, finished_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (guild_id, day_key, user_id) DO UPDATE SET
           guesses_json = excluded.guesses_json,
           status = excluded.status,
           attempts = excluded.attempts,
           reward_points = excluded.reward_points,
           shared = excluded.shared,
           finished_at = excluded.finished_at,
           updated_at = excluded.updated_at`,
      )
      .run(
        play.guildId,
        play.dayKey,
        play.userId,
        JSON.stringify(play.guesses),
        play.status,
        play.attempts,
        play.rewardPoints,
        play.shared ? 1 : 0,
        play.startedAt,
        play.finishedAt,
        play.updatedAt,
      );
    return Promise.resolve();
  }

  getWordleDayPlays(guildId: string, dayKey: string): Promise<WordlePlay[]> {
    const rows = this.db
      .prepare(
        `SELECT * FROM wordle_plays
         WHERE guild_id = ? AND day_key = ?
         ORDER BY CASE WHEN status = 'won' THEN 0 ELSE 1 END ASC, attempts ASC, COALESCE(finished_at, updated_at) ASC`,
      )
      .all(guildId, dayKey) as unknown as Array<{
      guild_id: string;
      day_key: string;
      user_id: string;
      guesses_json: string;
      status: string;
      attempts: number;
      reward_points: number;
      shared: number;
      started_at: number;
      finished_at: number | null;
      updated_at: number;
    }>;
    return Promise.resolve(rows.map((r) => this.mapWordlePlay(r)));
  }

  getWordleUserPlays(guildId: string, userId: string, limit = 90): Promise<WordlePlay[]> {
    const rows = this.db
      .prepare(
        `SELECT * FROM wordle_plays
         WHERE guild_id = ? AND user_id = ?
         ORDER BY day_key DESC
         LIMIT ?`,
      )
      .all(guildId, userId, limit) as unknown as Array<{
      guild_id: string;
      day_key: string;
      user_id: string;
      guesses_json: string;
      status: string;
      attempts: number;
      reward_points: number;
      shared: number;
      started_at: number;
      finished_at: number | null;
      updated_at: number;
    }>;
    return Promise.resolve(rows.map((r) => this.mapWordlePlay(r)));
  }

  close(): Promise<void> {
    this.db.close();
    return Promise.resolve();
  }
}
