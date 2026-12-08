import type { RepTagKey } from '../config/economy.js';

export type RepSource = 'command' | 'reply';
export type LeaderboardCategory = 'rep' | 'visopuan' | 'seri';
export type ShopCategory = 'color' | 'special_role' | 'chat_perm';
export type ChatPermKey = 'attach_files' | 'external_stickers';

export interface GuildSettings {
  guildId: string;
  repGiverCooldownMs: number;
  repTargetCooldownMs: number;
  repRewardPoints: number;
  replyRepEnabled: boolean;
  repReactionEmoji: string;
  repLogChannelId: string | null;
  happyHourEnabled: boolean;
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
  guessMin: number;
  guessMax: number;
  guessRewardPoints: number;
  guessIntervalMs: number;
  mainChatChannelId: string | null;
  shopChannelId: string | null;
  shopMessageId: string | null;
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
  controlMessageId: string | null;
  expiresAt: number;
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
  createdAt: number;
}
