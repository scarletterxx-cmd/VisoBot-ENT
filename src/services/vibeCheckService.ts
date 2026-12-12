import type { Client } from 'discord.js';
import { ECONOMY_CONFIG } from '../config/economy.js';
import type { BotRepository } from '../db/repository.js';
import type { VibeCheckConfig, VibeCheckDayState, VibeMoodKey } from '../db/types.js';
import { buildVibeCheckCard } from '../utils/communitySocialUi.js';
import { logger } from '../utils/logger.js';
import { getCalendarDay, getZonedWeekContext } from '../utils/time.js';
import { v2Payload } from '../utils/ui.js';
import type { EngagementService } from './engagementService.js';

export interface VibeMoodMeta {
  key: VibeMoodKey;
  emoji: string;
  label: string;
  headline: string;
}

export const VIBE_MOODS: readonly VibeMoodMeta[] = [
  { key: 'energetic', emoji: '🔥', label: 'Enerjik', headline: 'Enerjik' },
  { key: 'gaming', emoji: '🎮', label: 'Oyun Havasında', headline: 'Oyun Havasında' },
  { key: 'chill', emoji: '😂', label: 'Keyifli', headline: 'Keyifli' },
  { key: 'tired', emoji: '😴', label: 'Yorgun', headline: 'Yorgun' },
  { key: 'low', emoji: '🌧️', label: 'Modu Düşük', headline: 'Modu Düşük' },
];

export interface VibeSummary {
  totalVotes: number;
  counts: Record<VibeMoodKey, number>;
  percents: Record<VibeMoodKey, number>;
  dominant: { meta: VibeMoodMeta; count: number; percent: number } | null;
}

export function buildDefaultVibeCheckConfig(
  guildId: string,
  timestamp = Date.now(),
): VibeCheckConfig {
  return {
    guildId,
    enabled: true,
    channelId: null,
    hour: ECONOMY_CONFIG.vibeCheck.defaultHour,
    minute: ECONOMY_CONFIG.vibeCheck.defaultMinute,
    rewardPoints: ECONOMY_CONFIG.vibeCheck.defaultRewardPoints,
    lastPostedDay: null,
    updatedAt: timestamp,
  };
}

export function computeVibeSummary(state: VibeCheckDayState): VibeSummary {
  const counts: Record<VibeMoodKey, number> = {
    energetic: 0,
    gaming: 0,
    chill: 0,
    tired: 0,
    low: 0,
  };

  for (const mood of Object.values(state.votes)) {
    if (mood in counts) {
      counts[mood] += 1;
    }
  }

  const totalVotes = Object.values(counts).reduce((sum, n) => sum + n, 0);
  const percents: Record<VibeMoodKey, number> = {
    energetic: 0,
    gaming: 0,
    chill: 0,
    tired: 0,
    low: 0,
  };

  let dominant: VibeSummary['dominant'] = null;
  if (totalVotes > 0) {
    for (const meta of VIBE_MOODS) {
      const count = counts[meta.key];
      const percent = Math.round((count / totalVotes) * 100);
      percents[meta.key] = percent;
      if (!dominant || count > dominant.count) {
        dominant = { meta, count, percent };
      }
    }
  }

  return { totalVotes, counts, percents, dominant };
}

const CHECK_INTERVAL_MS = 60 * 1000;

export class VibeCheckService {
  private readonly repo: BotRepository;
  private readonly engagement: EngagementService;
  private readonly timeZone: string;
  private readonly now: () => number;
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

  getCurrentDayKey(): string {
    return getCalendarDay(this.now(), this.timeZone);
  }

  start(client: Client): void {
    this.client = client;
    if (this.checkTimer) return;

    this.checkTimer = setInterval(() => {
      void this.checkAndPostDueGuilds();
    }, CHECK_INTERVAL_MS);
    this.checkTimer.unref();

    void this.checkAndPostDueGuilds();
  }

  async getConfig(guildId: string): Promise<VibeCheckConfig> {
    const existing = await this.repo.getVibeCheckConfig(guildId);
    if (!existing) return buildDefaultVibeCheckConfig(guildId, this.now());
    return existing;
  }

  async updateConfig(
    guildId: string,
    patch: Partial<Omit<VibeCheckConfig, 'guildId' | 'updatedAt'>>,
  ): Promise<VibeCheckConfig> {
    const current = await this.getConfig(guildId);
    const next: VibeCheckConfig = {
      ...current,
      ...patch,
      guildId,
      updatedAt: this.now(),
    };
    await this.repo.upsertVibeCheckConfig(next);
    return next;
  }

  async getDayState(guildId: string, dayKey = this.getCurrentDayKey()): Promise<VibeCheckDayState> {
    const existing = await this.repo.getVibeCheckDay(guildId, dayKey);
    if (existing) return existing;
    return {
      guildId,
      dayKey,
      channelId: null,
      messageId: null,
      votes: {},
      rewardedUserIds: [],
      updatedAt: this.now(),
    };
  }

  async castVote(params: {
    guildId: string;
    userId: string;
    mood: VibeMoodKey;
    dayKey?: string;
  }): Promise<{
    state: VibeCheckDayState;
    summary: VibeSummary;
    awardedPoints: number;
    changedMood: boolean;
  }> {
    const dayKey = params.dayKey ?? this.getCurrentDayKey();
    const [config, state] = await Promise.all([
      this.getConfig(params.guildId),
      this.getDayState(params.guildId, dayKey),
    ]);

    const prevMood = state.votes[params.userId];
    const changedMood = prevMood !== undefined && prevMood !== params.mood;
    const alreadyRewarded = state.rewardedUserIds.includes(params.userId);
    const rewardPoints = Math.max(0, config.rewardPoints);
    const awardedPoints = !alreadyRewarded && rewardPoints > 0 ? rewardPoints : 0;

    const nextVotes: Record<string, VibeMoodKey> = {
      ...state.votes,
      [params.userId]: params.mood,
    };
    const nextRewarded =
      awardedPoints > 0 ? [...state.rewardedUserIds, params.userId] : state.rewardedUserIds;

    const nextState: VibeCheckDayState = {
      ...state,
      votes: nextVotes,
      rewardedUserIds: nextRewarded,
      updatedAt: this.now(),
    };

    await this.repo.upsertVibeCheckDay(nextState);

    if (awardedPoints > 0) {
      await this.engagement.awardBonusPoints(
        params.guildId,
        params.userId,
        awardedPoints,
        'vibe_check',
      );
    }

    return {
      state: nextState,
      summary: computeVibeSummary(nextState),
      awardedPoints,
      changedMood,
    };
  }

  async postDailyCard(
    client: Client,
    guildId: string,
    options?: { forceChannelId?: string; dayKey?: string },
  ): Promise<{ ok: boolean; message: string; channelId?: string }> {
    const [config, guildSettings] = await Promise.all([
      this.getConfig(guildId),
      this.engagement.getGuildSettings(guildId),
    ]);
    const channelId =
      options?.forceChannelId ?? config.channelId ?? guildSettings.mainChatChannelId;
    if (!channelId) {
      return {
        ok: false,
        message: 'Vibe Check kanalı ayarlanmamış (`/vibe-ayar ayarla kanal:...`).',
      };
    }

    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || !('send' in channel)) {
      return {
        ok: false,
        message: `<#${channelId}> kanalına erişilemiyor veya metin kanalı değil.`,
      };
    }

    const dayKey = options?.dayKey ?? this.getCurrentDayKey();
    const state = await this.getDayState(guildId, dayKey);
    const card = buildVibeCheckCard({ config, state });

    try {
      const sent = await channel.send(v2Payload(card));
      await this.repo.upsertVibeCheckDay({
        ...state,
        channelId,
        messageId: sent.id,
        updatedAt: this.now(),
      });
      await this.updateConfig(guildId, { lastPostedDay: dayKey });
      return {
        ok: true,
        message: `<#${channelId}> kanalına **Akşam Vibe Check** barometresi gönderildi!`,
        channelId,
      };
    } catch (err) {
      logger.warn({ err, guildId, channelId }, 'Failed sending daily Vibe Check card');
      return {
        ok: false,
        message: `<#${channelId}> kanalına Vibe Check mesajı gönderilemedi.`,
      };
    }
  }

  async checkAndPostDueGuilds(): Promise<void> {
    if (!this.client || !this.client.isReady() || this.checkInFlight) return;
    this.checkInFlight = true;

    try {
      const nowMs = this.now();
      const today = getCalendarDay(nowMs, this.timeZone);
      const { hour, minute } = getZonedWeekContext(nowMs, this.timeZone);
      const currentMinutes = hour * 60 + minute;

      for (const guild of this.client.guilds.cache.values()) {
        const config = await this.getConfig(guild.id);
        if (!config.enabled || !config.channelId) continue;
        if (config.lastPostedDay === today) continue;

        const targetMinutes = config.hour * 60 + config.minute;
        if (currentMinutes < targetMinutes) continue;

        await this.postDailyCard(this.client, guild.id, { dayKey: today });
      }
    } catch (err) {
      logger.warn({ err }, 'Vibe Check scheduler check failed');
    } finally {
      this.checkInFlight = false;
    }
  }

  dispose(): void {
    if (this.checkTimer) {
      clearInterval(this.checkTimer);
      this.checkTimer = null;
    }
  }
}
