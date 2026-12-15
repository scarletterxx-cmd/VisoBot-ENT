import type { Client } from 'discord.js';
import {
  evaluateWordleGuess,
  getDailyWordleSecret,
  getWordlePuzzleNumber,
  isValidTurkishWordleGuess,
  toTurkishUpper,
  type WordleCellState,
} from '../config/wordleWords.js';
import type { BotRepository } from '../db/repository.js';
import type { WordleConfig, WordlePlay, WordleUserStats } from '../db/types.js';
import { logger } from '../utils/logger.js';
import { getCalendarDay, getPreviousCalendarDay, getZonedWeekContext } from '../utils/time.js';
import { v2Payload } from '../utils/ui.js';
import { resolveDisplayNames } from '../utils/userNames.js';
import { buildWordleLobbyCard } from '../utils/wordleUi.js';
import type { EngagementService } from './engagementService.js';

const CHECK_INTERVAL_MS = 5 * 60 * 1000;
const MAX_GUESSES = 6;

function buildDefaultWordleConfig(guildId: string, nowMs: number): WordleConfig {
  return {
    guildId,
    enabled: true,
    channelId: null,
    postHour: 9,
    baseRewardPoints: 10,
    lastPostedDay: null,
    updatedAt: nowMs,
  };
}

function getEfficiencyBonus(attempts: number): number {
  if (attempts <= 2) return 6;
  if (attempts === 3) return 4;
  if (attempts === 4) return 2;
  return 0;
}

export type SubmitWordleGuessResult =
  | {
      ok: true;
      play: WordlePlay;
      secret: string;
      puzzleNumber: number;
      evaluations: WordleCellState[][];
      justFinished: boolean;
      newBalance?: number;
    }
  | {
      ok: false;
      message: string;
    };

export class WordleService {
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

  getTodayDayKey(): string {
    return getCalendarDay(this.now(), this.timeZone);
  }

  getSecretWord(guildId: string, dayKey = this.getTodayDayKey()): string {
    return getDailyWordleSecret(guildId, dayKey);
  }

  getPuzzleNumber(dayKey = this.getTodayDayKey()): number {
    return getWordlePuzzleNumber(dayKey);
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

  async getConfig(guildId: string): Promise<WordleConfig> {
    const existing = await this.repo.getWordleConfig(guildId);
    if (!existing) return buildDefaultWordleConfig(guildId, this.now());
    return existing;
  }

  async updateConfig(
    guildId: string,
    patch: Partial<Omit<WordleConfig, 'guildId' | 'updatedAt'>>,
  ): Promise<WordleConfig> {
    const current = await this.getConfig(guildId);
    const next: WordleConfig = {
      ...current,
      ...patch,
      guildId,
      updatedAt: this.now(),
    };
    await this.repo.upsertWordleConfig(next);
    return next;
  }

  async getOrCreatePlay(
    guildId: string,
    userId: string,
    dayKey = this.getTodayDayKey(),
  ): Promise<WordlePlay> {
    const existing = await this.repo.getWordlePlay(guildId, dayKey, userId);
    if (existing) return existing;

    const nowMs = this.now();
    return {
      guildId,
      dayKey,
      userId,
      guesses: [],
      status: 'playing',
      attempts: 0,
      rewardPoints: 0,
      shared: false,
      startedAt: nowMs,
      finishedAt: null,
      updatedAt: nowMs,
    };
  }

  evaluatePlay(play: WordlePlay): WordleCellState[][] {
    const secret = this.getSecretWord(play.guildId, play.dayKey);
    return play.guesses.map((g) => evaluateWordleGuess(g, secret));
  }

  async submitGuess(params: {
    guildId: string;
    userId: string;
    rawGuess: string;
    dayKey?: string;
  }): Promise<SubmitWordleGuessResult> {
    const dayKey = params.dayKey ?? this.getTodayDayKey();
    const todayKey = this.getTodayDayKey();
    if (dayKey !== todayKey) {
      return {
        ok: false,
        message:
          'Bu Wordle gününün süresi doldu! Bugünün yeni kelimesini oynamak için `/wordle oyna` kullan.',
      };
    }

    const normalized = toTurkishUpper(params.rawGuess);
    if (!isValidTurkishWordleGuess(normalized)) {
      return {
        ok: false,
        message:
          'Tahminin tam **5 harfli** ve yalnızca Türkçe harflerden (`A-Z`, `Ç, Ğ, İ, Ö, Ş, Ü`) oluşmalıdır.',
      };
    }

    const play = await this.getOrCreatePlay(params.guildId, params.userId, dayKey);
    if (play.status !== 'playing') {
      return {
        ok: false,
        message:
          'Bugünkü Wordle oyununu zaten tamamladın! Yarın `00:00` (TR) yeni kelime açılacak.',
      };
    }

    if (play.guesses.includes(normalized)) {
      return {
        ok: false,
        message: `\`${normalized}\` kelimesini bugün zaten denedin — farklı bir 5 harfli kelime dene!`,
      };
    }

    const secret = this.getSecretWord(params.guildId, dayKey);
    const nextGuesses = [...play.guesses, normalized];
    const attempts = nextGuesses.length;
    const nowMs = this.now();

    let status: WordlePlay['status'] = 'playing';
    let finishedAt: number | null = null;
    let rewardPoints = 0;
    let newBalance: number | undefined;

    if (normalized === secret) {
      status = 'won';
      finishedAt = nowMs;
      const config = await this.getConfig(params.guildId);
      rewardPoints = Math.max(0, config.baseRewardPoints) + getEfficiencyBonus(attempts);
      if (rewardPoints > 0) {
        newBalance = await this.engagement.awardBonusPoints(
          params.guildId,
          params.userId,
          rewardPoints,
          'wordle_win',
        );
      }
    } else if (attempts >= MAX_GUESSES) {
      status = 'lost';
      finishedAt = nowMs;
    }

    const updatedPlay: WordlePlay = {
      ...play,
      guesses: nextGuesses,
      status,
      attempts,
      rewardPoints,
      finishedAt,
      updatedAt: nowMs,
    };

    await this.repo.upsertWordlePlay(updatedPlay);

    return {
      ok: true,
      play: updatedPlay,
      secret,
      puzzleNumber: this.getPuzzleNumber(dayKey),
      evaluations: this.evaluatePlay(updatedPlay),
      justFinished: status !== 'playing',
      ...(newBalance !== undefined ? { newBalance } : {}),
    };
  }

  async markShared(
    guildId: string,
    userId: string,
    dayKey = this.getTodayDayKey(),
  ): Promise<{ ok: boolean; play?: WordlePlay; message?: string }> {
    const play = await this.repo.getWordlePlay(guildId, dayKey, userId);
    if (!play || play.status === 'playing') {
      return {
        ok: false,
        message: 'Sonucunu paylaşmak için önce bugünkü Wordle oyununu bitirmelisin.',
      };
    }
    if (play.shared) {
      return { ok: false, message: 'Bugünkü sonucunu zaten sohbete paylaştın!' };
    }

    const updated: WordlePlay = { ...play, shared: true, updatedAt: this.now() };
    await this.repo.upsertWordlePlay(updated);
    return { ok: true, play: updated };
  }

  async getDayLeaderboard(guildId: string, dayKey = this.getTodayDayKey()) {
    const plays = await this.repo.getWordleDayPlays(guildId, dayKey);
    const finished = plays.filter((p) => p.status !== 'playing');
    const winners = plays.filter((p) => p.status === 'won');
    return {
      dayKey,
      puzzleNumber: this.getPuzzleNumber(dayKey),
      totalPlayers: plays.length,
      finishedCount: finished.length,
      winners,
      plays,
    };
  }

  async getUserStats(guildId: string, userId: string): Promise<WordleUserStats> {
    const plays = await this.repo.getWordleUserPlays(guildId, userId, 180);
    const finished = plays.filter((p) => p.status !== 'playing');
    const wins = finished.filter((p) => p.status === 'won');
    const bestAttempts = wins.length > 0 ? Math.min(...wins.map((w) => w.attempts)) : null;
    const totalPointsEarned = wins.reduce((sum, w) => sum + w.rewardPoints, 0);

    // Consecutive daily win streak ending today or yesterday
    const wonDays = new Set(wins.map((w) => w.dayKey));
    const today = this.getTodayDayKey();
    let cursor = wonDays.has(today) ? today : getPreviousCalendarDay(today);
    let currentStreak = 0;
    while (wonDays.has(cursor)) {
      currentStreak += 1;
      cursor = getPreviousCalendarDay(cursor);
    }

    return {
      played: finished.length,
      won: wins.length,
      bestAttempts,
      currentStreak,
      totalPointsEarned,
    };
  }

  async postDailyLobby(
    client: Client,
    guildId: string,
    options?: { forceChannelId?: string; dayKey?: string },
  ): Promise<{ ok: boolean; message: string }> {
    const [config, guildSettings] = await Promise.all([
      this.getConfig(guildId),
      this.engagement.getGuildSettings(guildId),
    ]);
    const channelId =
      options?.forceChannelId ?? config.channelId ?? guildSettings.mainChatChannelId;
    if (!channelId) {
      return {
        ok: false,
        message: 'Wordle kanalı ayarlı değil (`/wordle-ayar ayarla kanal:...`).',
      };
    }

    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel || !channel.isTextBased() || !('send' in channel)) {
      return {
        ok: false,
        message: `<#${channelId}> kanalına erişilemiyor veya metin kanalı değil.`,
      };
    }

    const dayKey = options?.dayKey ?? this.getTodayDayKey();
    const board = await this.getDayLeaderboard(guildId, dayKey);
    const guild = client.guilds?.cache?.get(guildId) ?? null;
    const displayNames = await resolveDisplayNames(
      client,
      guild,
      board.winners.slice(0, 10).map((w) => w.userId),
    );
    const card = buildWordleLobbyCard({
      config,
      dayKey,
      puzzleNumber: board.puzzleNumber,
      totalPlayers: board.totalPlayers,
      winners: board.winners,
      displayNames,
    });

    try {
      await channel.send(v2Payload(card));
      await this.updateConfig(guildId, { lastPostedDay: dayKey });
      return {
        ok: true,
        message: `<#${channelId}> kanalına **Türkçe Wordle #${board.puzzleNumber}** kartı gönderildi!`,
      };
    } catch (err) {
      logger.warn({ err, guildId, channelId }, 'Failed sending daily Wordle lobby card');
      return { ok: false, message: `<#${channelId}> kanalına mesaj gönderilemedi.` };
    }
  }

  async checkAndPostDueGuilds(): Promise<void> {
    if (!this.client || !this.client.isReady() || this.checkInFlight) return;
    this.checkInFlight = true;

    try {
      const nowMs = this.now();
      const todayKey = getCalendarDay(nowMs, this.timeZone);
      const { hour } = getZonedWeekContext(nowMs, this.timeZone);

      for (const guild of this.client.guilds.cache.values()) {
        const config = await this.getConfig(guild.id);
        if (!config.enabled || !config.channelId) continue;
        if (config.lastPostedDay === todayKey) continue;
        if (hour < config.postHour) continue;

        await this.postDailyLobby(this.client, guild.id, { dayKey: todayKey });
      }
    } catch (err) {
      logger.warn({ err }, 'Wordle daily scheduler check failed');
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
