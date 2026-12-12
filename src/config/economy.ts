export type RepTagKey = 'yardim' | 'eglence' | 'guvenilir' | 'aktif';

export interface RepTagMeta {
  key: RepTagKey;
  emoji: string;
  label: string;
}

export const REP_TAGS: Record<RepTagKey, RepTagMeta> = {
  yardim: { key: 'yardim', emoji: '🧠', label: 'Yardımsever' },
  eglence: { key: 'eglence', emoji: '😂', label: 'Eğlenceli' },
  guvenilir: { key: 'guvenilir', emoji: '🤝', label: 'Güvenilir' },
  aktif: { key: 'aktif', emoji: '🔥', label: 'Aktif & Destek' },
};

export interface RepRank {
  minRep: number;
  title: string;
  emoji: string;
}

export const REP_RANKS: readonly RepRank[] = [
  { minRep: 75, title: 'Topluluk Efsanesi', emoji: '💠' },
  { minRep: 35, title: 'Topluluk İkonu', emoji: '👑' },
  { minRep: 15, title: 'Güvenilir İsim', emoji: '🛡️' },
  { minRep: 5, title: 'Sevilen Üye', emoji: '⭐' },
  { minRep: 0, title: 'Yeni Yüz', emoji: '🌱' },
];

export function getRepRank(repCount: number): RepRank {
  return REP_RANKS.find((rank) => repCount >= rank.minRep) ?? REP_RANKS[REP_RANKS.length - 1]!;
}

export function getNextRepRank(repCount: number): RepRank | null {
  const ascending = [...REP_RANKS].reverse();
  return ascending.find((rank) => rank.minRep > repCount) ?? null;
}

export const ECONOMY_CONFIG = {
  currencyName: 'VisoPuan',
  rep: {
    /** Default minimum time before a user can give rep to anyone again (2 hours). */
    giverCooldownMs: 2 * 60 * 60 * 1000,
    /** Default minimum time before giving rep to the exact same user again (24 hours). */
    sameTargetCooldownMs: 24 * 60 * 60 * 1000,
    /** Default VisoPuan awarded to the rep recipient. */
    recipientVisoPoints: 3,
    /** Max length for optional rep reason. */
    maxReasonLength: 160,
    /** Max length for user's custom rep card message. */
    maxCardMessageLength: 200,
    /** Max size (bytes) for uploaded custom rep card photo stored in DB. */
    maxCardImageBytes: 1_500_000,
    /** Default reaction emoji on reply-triggered rep. */
    defaultReactionEmoji: '⭐',
  },
  daily: {
    /** Base daily VisoPuan reward. */
    basePoints: 5,
    /** Regular days give basePoints unless hitting a milestone. */
    streakBonusPerDay: 0,
    /** Cap for regular streak bonus. */
    maxStreakBonus: 0,
    /** Every N days of streak grants a milestone bonus. */
    milestoneIntervalDays: 7,
    /** Extra VisoPuan awarded on 7-day milestones. */
    milestoneBonusPoints: 15,
  },
  happyHour: {
    /** Distinct users required in a channel within the same minute. */
    triggerUniqueUsers: 3,
    /** Per-minute chance percentage (0-100) to trigger Tatlı Saat once 3 distinct chatters speak. */
    triggerChancePercent: 8,
    /** Window length representing one clock minute (60s). */
    triggerWindowMs: 60 * 1000,
    /** Duration of active Tatlı Saat (1 minute). */
    durationMs: 60 * 1000,
    /** VisoPuan earned once per participant chatting during Tatlı Saat. */
    rewardPoints: 5,
    /** No extra cooldown beyond active session duration; every minute gets its own 8% roll. */
    cooldownMs: 0,
    /** Delay after Tatlı Saat ends before cleaning up its announcement messages (5 minutes). */
    messageDeleteDelayMs: 5 * 60 * 1000,
  },
  voice: {
    /** Interval for scanning active voice channels (1 minute). */
    tickIntervalMs: 60 * 1000,
    /** Active minutes required to earn voice activity VisoPuan. */
    intervalMinutes: 15,
    /** VisoPuan earned per intervalMinutes of active voice time. */
    rewardPoints: 2,
    /** Minimum non-bot, non-deafened members required in the voice channel. */
    minMembers: 2,
    /** Whether Voice Happy Hour is enabled by default. */
    happyHourEnabled: true,
    /** Active non-deafened members in a voice channel needed to start Voice Happy Hour. */
    happyHourTriggerUsers: 4,
    /** Chance percentage (0-100) at each top of the hour (xx:00) to trigger Voice Happy Hour. */
    happyHourChancePercent: 30,
    /** Duration of an active Voice Happy Hour window (2 minutes). */
    happyHourDurationMs: 2 * 60 * 1000,
    /** VisoPuan awarded once per participant during Voice Happy Hour. */
    happyHourRewardPoints: 5,
    /** Delay after Voice Happy Hour ends before cleaning up its announcement messages (5 minutes). */
    happyHourMessageDeleteDelayMs: 5 * 60 * 1000,
  },
  privateRooms: {
    /** Minimum Rep required to rent/open a private voice room (not consumed). */
    minRepRequired: 10,
    /** Default VisoPuan prices for 1 / 7 / 30 day rentals. */
    prices: {
      1: 10,
      7: 60,
      30: 200,
    } as Record<1 | 7 | 30, number>,
    /** Maximum voice channel name length allowed by Discord. */
    maxNameLength: 100,
    /** Maximum number of moderators a private room owner can appoint. */
    maxModerators: 5,
  },
  numberGuess: {
    min: 1,
    max: 100,
    rewardPoints: 10,
    roundDurationMs: 2 * 60 * 1000,
    autoIntervalMs: 30 * 60 * 1000,
    guessCooldownMs: 2500,
  },
  quickEvents: {
    roundDurationMs: 90 * 1000,
    defaultRewardPoints: 8,
  },
  welcome: {
    defaultWelcomeMessage:
      'Sunucumuza hoş geldin {user}! Sohbete katılıp `/günlük` ve `/rep` ile VisoPuan kazanmaya başlayabilirsin.',
    defaultBoostRewardPoints: 50,
    defaultBoostMessage: '{user} sunucumuza **Boost** basarak destek oldu! Harikasın, teşekkürler!',
  },
  shop: {
    defaultColorPrice: 500,
    defaultColorDurationDays: 30,
    defaultSpecialRolePrice: 1000,
    defaultSpecialRoleDurationDays: 30,
    defaultAttachFilesPrice: 120,
    defaultExternalStickersPrice: 100,
    defaultPermDurationDays: 30,
    defaultCustomRolePrice: 250,
    defaultCustomRoleDurationDays: 30,
    maxRoleIconBytes: 256 * 1024,
  },
  starboard: {
    defaultThreshold: 5,
    defaultEmoji: '⭐',
    defaultRewardPoints: 5,
  },
  weeklyChampions: {
    defaultRewardPoints: 25,
    /** Sunday at 21:00 (Europe/Istanbul) for weekly champion summary. */
    announceWeekday: 0,
    announceHour: 21,
    messageCountCooldownMs: 3_000,
  },
  gazette: {
    defaultPaperName: 'VisoGazete',
    defaultSubtitle: 'Sunucunun Haftalık Magazin & Dedikodu Bülteni',
    defaultAccentColorHex: '#F59E0B',
    defaultPublishWeekday: 0, // Sunday
    defaultPublishHour: 20, // 20:00 Europe/Istanbul
    defaultRewardPoints: 15,
    nightStartHour: 2, // 02:00
    nightEndHour: 6, // 06:00 (exclusive: 02:00 - 05:59)
    maxCustomStories: 3,
    maxCharsPerMessage: 500,
    minChatterboxMessages: 15,
  },
  blindBuddy: {
    defaultRewardPoints: 40,
    /** Monday at 18:00 (Europe/Istanbul) auto-pair if enabled. */
    defaultPairWeekday: 1,
    defaultPairHour: 18,
  },
  vibeCheck: {
    defaultRewardPoints: 3,
    /** Every evening at 21:30 (Europe/Istanbul). */
    defaultHour: 21,
    defaultMinute: 30,
  },
} as const;

export type RoomDurationDays = 1 | 7 | 30;
