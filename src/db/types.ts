import type { RepTagKey } from '../config/economy.js';

export type RepSource = 'command' | 'reply';
export type LeaderboardCategory = 'rep' | 'visopuan' | 'seri' | 'ses';
export type ShopCategory = 'color' | 'special_role' | 'chat_perm' | 'custom_role';
export type ChatPermKey = 'attach_files' | 'external_stickers';
export type AutoEventMode = 'all' | 'guess_only';
export type WeeklyCategory = 'messages' | 'voiceMinutes' | 'repCount' | 'eventWins';

export interface GuildSettings {
  guildId: string;
  repGiverCooldownMs: number;
  repTargetCooldownMs: number;
  repRewardPoints: number;
  replyRepEnabled: boolean;
  repReactionEmoji: string;
  repLogChannelId: string | null;
  happyHourEnabled: boolean;
  voiceActivityEnabled: boolean;
  voiceIntervalMinutes: number;
  voiceRewardPoints: number;
  voiceMinMembers: number;
  voiceHappyHourEnabled: boolean;
  voiceHappyHourTriggerUsers: number;
  voiceHappyHourChancePercent: number;
  voiceHappyHourRewardPoints: number;
  voiceHappyHourMentionUsers: boolean;
  voiceAnnounceChannelId: string | null;
  roomCategoryId: string | null;
  roomMinRep: number;
  roomPrice1d: number;
  roomPrice7d: number;
  roomPrice30d: number;
  roomInfoChannelId: string | null;
  roomInfoMessageId: string | null;
  eventChannelId: string | null;
  eventRoleId: string | null;
  guessEnabled: boolean;
  autoEventMode: AutoEventMode;
  guessMin: number;
  guessMax: number;
  guessRewardPoints: number;
  guessIntervalMs: number;
  mainChatChannelId: string | null;
  shopChannelId: string | null;
  shopMessageId: string | null;
  welcomeEnabled: boolean;
  welcomeChannelId: string | null;
  welcomeMessage: string | null;
  welcomeAutoRoleId: string | null;
  boostEnabled: boolean;
  boostChannelId: string | null;
  boostRewardPoints: number;
  boostMessage: string | null;
  starboardEnabled: boolean;
  starboardChannelId: string | null;
  starboardThreshold: number;
  starboardEmoji: string;
  starboardRewardPoints: number;
  weeklyEnabled: boolean;
  weeklyChannelId: string | null;
  weeklyRoleId: string | null;
  weeklyRewardPoints: number;
  lastWeeklySummaryWeek: string | null;
  auditLogChannelId: string | null;
  shopDiscountPercent: number;
  shopDiscountCategory: 'all' | ShopCategory | null;
  shopDiscountEndsAt: number | null;
  eventQuietHoursEnabled: boolean;
  eventQuietStartHour: number;
  eventQuietEndHour: number;
  eventRequireActivity: boolean;
}

export interface RoomPreset {
  channelName: string;
  userLimit: number;
  moderatorUserIds: string[];
}

export interface UserProfile {
  guildId: string;
  userId: string;
  repCount: number;
  visoPoints: number;
  streakCount: number;
  bestStreak: number;
  lastDailyDay: string | null;
  lastRepGivenAt: number | null;
  voiceMinutes: number;
  voiceProgressMinutes: number;
  repCardMessage: string | null;
  repCardImageUrl: string | null;
  repCardImageData: string | null;
  repCardColorHex: string | null;
  dailyReminderOptIn: boolean;
  lastDailyReminderDay: string | null;
  roomPreset: RoomPreset | null;
}

export interface RecordVoiceActivityResult {
  voiceMinutes: number;
  voiceProgressMinutes: number;
  awardedPoints: number;
  totalVisoPoints: number;
}

export interface RepLogEntry {
  fromUserId: string;
  toUserId: string;
  reason: string | null;
  tag: RepTagKey | null;
  source: RepSource;
  createdAt: number;
}

export interface PointTransactionEntry {
  amount: number;
  reason: string;
  createdAt: number;
}

export type GiveRepResult =
  | {
      ok: true;
      awardedPoints: number;
      recipientRepCount: number;
      recipientVisoPoints: number;
      reason: string | null;
      tag: RepTagKey | null;
    }
  | {
      ok: false;
      code: 'SELF_REP' | 'GIVER_COOLDOWN' | 'TARGET_COOLDOWN';
      remainingMs?: number;
    };

export type ClaimDailyOutcome =
  | {
      ok: true;
      basePoints: number;
      streakBonus: number;
      milestoneBonus: number;
      totalAwarded: number;
      newStreak: number;
      bestStreak: number;
      totalVisoPoints: number;
    }
  | {
      ok: false;
      code: 'ALREADY_CLAIMED';
      streakCount: number;
    };

export type ClaimDailyResult =
  | {
      ok: true;
      basePoints: number;
      streakBonus: number;
      milestoneBonus: number;
      totalAwarded: number;
      newStreak: number;
      bestStreak: number;
      totalVisoPoints: number;
    }
  | {
      ok: false;
      code: 'ALREADY_CLAIMED';
      remainingMs: number;
      streakCount: number;
    };

export type SpendPointsResult =
  | { ok: true; newBalance: number }
  | { ok: false; code: 'INSUFFICIENT_POINTS'; currentBalance: number; required: number };

export interface LeaderboardEntry {
  userId: string;
  repCount: number;
  visoPoints: number;
  streakCount: number;
  bestStreak: number;
  voiceMinutes: number;
}

export interface PrivateRoom {
  channelId: string;
  guildId: string;
  ownerId: string;
  channelName: string;
  userLimit: number;
  isLocked: boolean;
  isHidden: boolean;
  bannedUserIds: string[];
  allowedUserIds: string[];
  moderatorUserIds: string[];
  controlMessageId: string | null;
  expiresAt: number;
  expiryWarned: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface ShopItem {
  guildId: string;
  itemKey: string;
  category: ShopCategory;
  name: string;
  description: string;
  emoji: string;
  price: number;
  durationDays: number | null;
  roleId: string | null;
  permKey: ChatPermKey | null;
  enabled: boolean;
  sortOrder: number;
}

export interface UserPurchase {
  id: string;
  guildId: string;
  userId: string;
  itemKey: string;
  category: ShopCategory;
  roleId: string | null;
  channelId: string | null;
  permKey: ChatPermKey | null;
  expiresAt: number | null;
  active: boolean;
  autoRenew: boolean;
  expiryWarnedAt: number | null;
  createdAt: number;
}

export interface StarboardEntry {
  guildId: string;
  sourceChannelId: string;
  sourceMessageId: string;
  starboardMessageId: string;
  authorId: string;
  starCount: number;
  rewarded: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface WeeklyUserStats {
  guildId: string;
  weekKey: string;
  userId: string;
  messages: number;
  voiceMinutes: number;
  repCount: number;
  eventWins: number;
  updatedAt: number;
}

export type GazetteCategoryKey =
  | 'night_owl'
  | 'voice_marathon'
  | 'best_duo'
  | 'silent_killer'
  | 'chatterbox'
  | 'star_magnet'
  | 'emoji_king'
  | 'wordle_master'
  | 'event_hunter';

export type GazetteTone = 'magazin' | 'resmi' | 'kaos';

export interface GazetteCategoryOverride {
  emoji?: string;
  title?: string;
  template?: string;
}

export interface GazetteCustomStory {
  id: string;
  title: string;
  body: string;
  authorId: string;
  createdAt: number;
}

export interface GazetteArchivedAward {
  category: GazetteCategoryKey;
  emoji: string;
  title: string;
  headline: string;
  primaryUserId: string;
  secondaryUserId?: string;
  runnerUpText?: string;
}

export interface GazetteArchivedSummary {
  totalMessages: number;
  totalNightMessages: number;
  totalReps: number;
  totalStarboards: number;
  activeMembers: number;
  longestSessionMinutes: number;
  prevTotalMessages?: number;
  messagesDeltaPct?: number | null;
  dominantVibeText?: string | null;
}

export interface GazetteArchivedEdition {
  guildId: string;
  issueNumber: number;
  weekKey: string;
  paperName: string;
  subtitle: string;
  accentColorHex: string;
  tone: GazetteTone;
  bannerUrl: string | null;
  footerText: string | null;
  showServerStats: boolean;
  awards: GazetteArchivedAward[];
  summary: GazetteArchivedSummary;
  customStories: GazetteCustomStory[];
  publishedAt: number;
}

export interface GazetteConfig {
  guildId: string;
  enabled: boolean;
  channelId: string | null;
  mentionRoleId: string | null;
  paperName: string;
  subtitle: string;
  accentColorHex: string;
  tone: GazetteTone;
  bannerUrl: string | null;
  footerText: string | null;
  publishWeekday: number;
  publishHour: number;
  rewardPoints: number;
  mentionWinners: boolean;
  showServerStats: boolean;
  enabledCategories: GazetteCategoryKey[];
  categoryOverrides: Partial<Record<GazetteCategoryKey, GazetteCategoryOverride>>;
  customStories: GazetteCustomStory[];
  issueNumber: number;
  lastPublishedWeek: string | null;
  updatedAt: number;
}

export interface GazetteUserMetrics {
  guildId: string;
  weekKey: string;
  userId: string;
  messages: number;
  totalChars: number;
  nightMessages: number;
  nightVoiceMinutes: number;
  longestVoiceSessionMinutes: number;
  repliesReceived: number;
  reactionsGiven: number;
  starboardCount: number;
  repCount: number;
  updatedAt: number;
}

export interface GazettePairMetrics {
  guildId: string;
  weekKey: string;
  userA: string;
  userB: string;
  replyCount: number;
  repCount: number;
  score: number;
  updatedAt: number;
}

export interface BlindBuddyConfig {
  guildId: string;
  enabled: boolean;
  channelId: string | null;
  rewardPoints: number;
  pairWeekday: number;
  pairHour: number;
  lastPairedWeek: string | null;
  updatedAt: number;
}

export interface BlindBuddyPair {
  id: string;
  memberIds: string[];
  missionKey: string;
  missionText: string;
  progress: number;
  target: number;
  unit: string;
  completed: boolean;
  completedAt: number | null;
}

export interface BlindBuddyWeekState {
  guildId: string;
  weekKey: string;
  signupUserIds: string[];
  pairs: BlindBuddyPair[];
  updatedAt: number;
}

export type VibeMoodKey = 'energetic' | 'gaming' | 'chill' | 'tired' | 'low';

export interface VibeCheckConfig {
  guildId: string;
  enabled: boolean;
  channelId: string | null;
  hour: number;
  minute: number;
  rewardPoints: number;
  lastPostedDay: string | null;
  updatedAt: number;
}

export interface VibeCheckDayState {
  guildId: string;
  dayKey: string;
  channelId: string | null;
  messageId: string | null;
  votes: Record<string, VibeMoodKey>;
  rewardedUserIds: string[];
  updatedAt: number;
}

export type WordlePlayStatus = 'playing' | 'won' | 'lost';

export interface WordleConfig {
  guildId: string;
  enabled: boolean;
  channelId: string | null;
  postHour: number;
  baseRewardPoints: number;
  lastPostedDay: string | null;
  updatedAt: number;
}

export interface WordlePlay {
  guildId: string;
  dayKey: string;
  userId: string;
  guesses: string[];
  status: WordlePlayStatus;
  attempts: number;
  rewardPoints: number;
  shared: boolean;
  startedAt: number;
  finishedAt: number | null;
  updatedAt: number;
}

export interface WordleUserStats {
  played: number;
  won: number;
  bestAttempts: number | null;
  currentStreak: number;
  totalPointsEarned: number;
}
