import type { Client } from 'discord.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { BotRepository } from '../db/repository.js';
import type { WeeklyCategory, WeeklyUserStats } from '../db/types.js';
import { logger } from '../utils/logger.js';
import { getZonedWeekContext } from '../utils/time.js';
import { v2Payload } from '../utils/ui.js';
import { buildWeeklyChampionsCard } from '../utils/weeklyUi.js';
import type { EngagementService } from './engagementService.js';

export interface WeeklyStandings {
  weekKey: string;
  messages: WeeklyUserStats[];
  voiceMinutes: WeeklyUserStats[];
  repCount: WeeklyUserStats[];
  eventWins: WeeklyUserStats[];
}

export interface PublishWeeklyResult {
  ok: boolean;
  message: string;
  weekKey?: string;
  channelId?: string;
  awardedChampions?: Array<{ category: WeeklyCategory; userId: string; points: number }>;
}

const WEEKLY_CATEGORIES: readonly WeeklyCategory[] = [
  'messages',
  'voiceMinutes',
  'repCount',
  'eventWins',
];

const CHECK_INTERVAL_MS = 5 * 60 * 1000;

export class WeeklyChampionsService {
  private readonly repo: BotRepository;
  private readonly engagement: EngagementService;
  private readonly timeZone: string;
  private readonly now: () => number;
  private readonly lastMessageAt = new Map<string, number>();
  private checkTimer: ReturnType<typeof setInterval> | null = null;
  private client: Client | null = null;
  private checkInFlight = false;

  constructor(
    repo: BotRepository,
    engagement: EngagementService,
    options?: { timeZone?: string; now?: () => number },
  ) {
    this.repo = repo;
    this.engagement = engagement;
    this.timeZone = options?.timeZone ?? 'Europe/Istanbul';
    this.now = options?.now ?? (() => Date.now());
  }

  getCurrentWeekKey(): string {
    return getZonedWeekContext(this.now(), this.timeZone).weekKey;
  }

  start(client: Client): void {
    this.client = client;
    if (this.checkTimer) return;

    this.checkTimer = setInterval(() => {
      void this.checkAndPublishDueGuilds();
    }, CHECK_INTERVAL_MS);
    this.checkTimer.unref();

    // Also run once shortly after startup in case the bot restarted during the Sunday window.
    void this.checkAndPublishDueGuilds();
  }

  async recordMessage(guildId: string, userId: string): Promise<boolean> {
    const timestamp = this.now();
    const throttleKey = `${guildId}:${userId}`;
    const prev = this.lastMessageAt.get(throttleKey) ?? 0;
    if (timestamp - prev < ECONOMY_CONFIG.weeklyChampions.messageCountCooldownMs) {
      return false;
    }
    this.lastMessageAt.set(throttleKey, timestamp);

    await this.repo.incrementWeeklyStat({
      guildId,
      weekKey: this.getCurrentWeekKey(),
      userId,
      field: 'messages',
      delta: 1,
      timestamp,
    });
    return true;
  }

  async recordVoiceMinute(guildId: string, userId: string, minutes = 1): Promise<void> {
    if (minutes <= 0) return;
    await this.repo.incrementWeeklyStat({
      guildId,
      weekKey: this.getCurrentWeekKey(),
      userId,
      field: 'voiceMinutes',
      delta: minutes,
      timestamp: this.now(),
    });
  }

  async recordRep(guildId: string, userId: string): Promise<void> {
    await this.repo.incrementWeeklyStat({
      guildId,
      weekKey: this.getCurrentWeekKey(),
      userId,
      field: 'repCount',
      delta: 1,
      timestamp: this.now(),
    });
  }

  async recordEventWin(guildId: string, userId: string): Promise<void> {
    await this.repo.incrementWeeklyStat({
      guildId,
      weekKey: this.getCurrentWeekKey(),
      userId,
      field: 'eventWins',
      delta: 1,
      timestamp: this.now(),
    });
  }

  async getStandings(
    guildId: string,
    weekKey = this.getCurrentWeekKey(),
    limit = 3,
  ): Promise<WeeklyStandings> {
    const [messages, voiceMinutes, repCount, eventWins] = await Promise.all([
      this.repo.getWeeklyTop(guildId, weekKey, 'messages', limit),
      this.repo.getWeeklyTop(guildId, weekKey, 'voiceMinutes', limit),
      this.repo.getWeeklyTop(guildId, weekKey, 'repCount', limit),
      this.repo.getWeeklyTop(guildId, weekKey, 'eventWins', limit),
    ]);

    return {
      weekKey,
      messages,
      voiceMinutes,
      repCount,
      eventWins,
    };
  }

  async getUserWeeklyStats(
    guildId: string,
    userId: string,
    weekKey = this.getCurrentWeekKey(),
  ): Promise<WeeklyUserStats> {
    const existing = await this.repo.getWeeklyUserStats(guildId, weekKey, userId);
    if (existing) return existing;
    return {
      guildId,
      weekKey,
      userId,
      messages: 0,
      voiceMinutes: 0,
      repCount: 0,
      eventWins: 0,
      updatedAt: 0,
    };
  }

  async publishSummary(
    client: Client,
    guildId: string,
    options?: {
      weekKey?: string;
      distributeRewards?: boolean;
      forceChannelId?: string;
    },
  ): Promise<PublishWeeklyResult> {
    const settings = await this.engagement.getGuildSettings(guildId);
    const channelId =
      options?.forceChannelId ?? settings.weeklyChannelId ?? settings.mainChatChannelId;
    if (!channelId) {
      return {
        ok: false,
        message: 'Haftalık özet kanalı ayarlanmamış (`/haftalık-ayar ayarla kanal:...`).',
      };
    }

    const weekKey = options?.weekKey ?? this.getCurrentWeekKey();
    const distributeRewards = options?.distributeRewards ?? false;

    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || !('send' in channel)) {
      return {
        ok: false,
        message: `<#${channelId}> kanalına erişilemiyor veya metin kanalı değil.`,
      };
    }

    const standings = await this.getStandings(guildId, weekKey, 3);
    const rewardPoints = Math.max(0, settings.weeklyRewardPoints);
    const awardedChampions: Array<{ category: WeeklyCategory; userId: string; points: number }> =
      [];

    if (distributeRewards && rewardPoints > 0) {
      for (const category of WEEKLY_CATEGORIES) {
        const winner = standings[category][0];
        if (!winner) continue;
        await this.engagement.awardBonusPoints(
          guildId,
          winner.userId,
          rewardPoints,
          `weekly_champion:${category}`,
        );
        awardedChampions.push({ category, userId: winner.userId, points: rewardPoints });
      }
    }

    const winnerIds = Array.from(
      new Set(
        WEEKLY_CATEGORIES.map((cat) => standings[cat][0]?.userId).filter((id): id is string =>
          Boolean(id),
        ),
      ),
    );

    const card = buildWeeklyChampionsCard({
      standings,
      rewardPoints,
      isFinalAnnouncement: true,
      rewardsDistributed: distributeRewards && rewardPoints > 0,
      mentionRoleId: settings.weeklyRoleId,
    });

    try {
      await channel.send({
        ...v2Payload(card),
        allowedMentions: {
          users: winnerIds,
          roles: settings.weeklyRoleId ? [settings.weeklyRoleId] : [],
        },
      });
    } catch (err) {
      logger.warn({ err, guildId, channelId }, 'Failed sending weekly champions card');
      return {
        ok: false,
        message: `<#${channelId}> kanalına Haftanın Yıldızları mesajı gönderilemedi.`,
      };
    }

    if (distributeRewards) {
      await this.engagement.updateGuildSettings(guildId, {
        lastWeeklySummaryWeek: weekKey,
      });
    }

    return {
      ok: true,
      message: `<#${channelId}> kanalında Haftanın Yıldızları yayınlandı!`,
      weekKey,
      channelId,
      awardedChampions,
    };
  }

  async checkAndPublishDueGuilds(): Promise<void> {
    if (!this.client || !this.client.isReady() || this.checkInFlight) return;
    this.checkInFlight = true;

    try {
      const ctx = getZonedWeekContext(this.now(), this.timeZone);
      const isDueWindow =
        ctx.weekday === ECONOMY_CONFIG.weeklyChampions.announceWeekday &&
        ctx.hour >= ECONOMY_CONFIG.weeklyChampions.announceHour;
      if (!isDueWindow) return;

      for (const guild of this.client.guilds.cache.values()) {
        const settings = await this.engagement.getGuildSettings(guild.id);
        if (!settings.weeklyEnabled || !settings.weeklyChannelId) continue;
        if (settings.lastWeeklySummaryWeek === ctx.weekKey) continue;

        const standings = await this.getStandings(guild.id, ctx.weekKey, 1);
        const hasAnyActivity =
          standings.messages.length > 0 ||
          standings.voiceMinutes.length > 0 ||
          standings.repCount.length > 0 ||
          standings.eventWins.length > 0;
        if (!hasAnyActivity) {
          await this.engagement.updateGuildSettings(guild.id, {
            lastWeeklySummaryWeek: ctx.weekKey,
          });
          continue;
        }

        await this.publishSummary(this.client, guild.id, {
          weekKey: ctx.weekKey,
          distributeRewards: true,
        });
      }
    } catch (err) {
      logger.warn({ err }, 'Weekly champions scheduler check failed');
    } finally {
      this.checkInFlight = false;
    }
  }

  dispose(): void {
    if (this.checkTimer) {
      clearInterval(this.checkTimer);
      this.checkTimer = null;
    }
    this.lastMessageAt.clear();
  }
}
